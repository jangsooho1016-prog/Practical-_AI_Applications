import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { getDb } from "@/lib/db/sqlite";
import { IpRateLimiter } from "@/lib/server-guards";
import {
  LOGIN_FAIL_MAX,
  LOGIN_FAIL_WINDOW_MS,
  LOGIN_LOCKOUT_SEC,
  RESET_TOKEN_TTL_MS,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
} from "@/lib/profile-constants";
import { Step3ApiError, type AuthUser } from "@/types/profile";

if (typeof window !== "undefined") {
  throw new Error("auth 모듈은 서버에서만 사용할 수 있습니다.");
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validatePasswordStrength(password: string): boolean {
  return password.length >= 8 && /[A-Za-z]/.test(password) && /[0-9]/.test(password);
}

// 비동기 scrypt (libuv 스레드풀에서 실행 → 이벤트 루프 차단 방지)
const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: string,
  keylen: number,
) => Promise<Buffer>;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scryptAsync(password, salt, 64)).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hexHash] = parts;
  const derived = await scryptAsync(password, salt, 64);
  const expected = Buffer.from(hexHash, "hex");
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

/** 존재하지 않는 계정에도 같은 비용의 검증을 수행해 응답 시간으로 가입 여부가 드러나지 않게 한다. */
let dummyHashPromise: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  dummyHashPromise ??= hashPassword(randomBytes(16).toString("hex"));
  return dummyHashPromise;
}

function sha256(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function deriveDefaultNickname(email: string): string {
  const prefix = email.split("@")[0]?.trim() ?? "";
  const cleaned = prefix.replace(/\s+/g, "").slice(0, 20);
  if (cleaned.length >= 2) return cleaned;
  return "요리사";
}

/** 로그인 브루트포스 방어 (FR-3.1: 5회 실패 시 임시 지연) */
class LoginThrottle {
  private failures = new Map<string, { times: number[]; lockedUntil: number }>();
  private lastSweepAt = 0;

  constructor(
    private maxFailures = LOGIN_FAIL_MAX,
    private maxKeys = 10_000,
  ) {}

  check(key: string, now = Date.now()): { allowed: boolean; retryAfterSec: number } {
    this.sweep(now);
    const entry = this.failures.get(key);
    if (!entry) return { allowed: true, retryAfterSec: 0 };
    if (entry.lockedUntil > now) {
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)) };
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  recordFailure(key: string, now = Date.now()): void {
    const entry = this.failures.get(key) ?? { times: [], lockedUntil: 0 };
    entry.times = entry.times.filter((t) => now - t < LOGIN_FAIL_WINDOW_MS);
    entry.times.push(now);
    if (entry.times.length >= this.maxFailures) {
      entry.lockedUntil = now + LOGIN_LOCKOUT_SEC * 1000;
      entry.times = [];
    }
    // 재삽입으로 최근 사용 순서 유지, 최대 키 수 초과 시 오래된 키부터 제거
    this.failures.delete(key);
    this.failures.set(key, entry);
    while (this.failures.size > this.maxKeys) {
      const oldest = this.failures.keys().next().value;
      if (oldest === undefined) break;
      this.failures.delete(oldest);
    }
  }

  clear(key: string): void {
    this.failures.delete(key);
  }

  /** 잠금이 끝났고 윈도우 내 실패 기록이 없는 항목을 주기적으로 삭제 (메모리 누수 방지) */
  private sweep(now: number): void {
    if (now - this.lastSweepAt < 60_000) return;
    this.lastSweepAt = now;
    for (const [key, entry] of this.failures) {
      const hasRecent = entry.times.some((t) => now - t < LOGIN_FAIL_WINDOW_MS);
      if (entry.lockedUntil <= now && !hasRecent) this.failures.delete(key);
    }
  }

  get size(): number {
    return this.failures.size;
  }

  reset(): void {
    this.failures.clear();
    this.lastSweepAt = 0;
  }
}

/** IP+이메일 조합 스로틀 (기본 5회) */
export const loginThrottle = new LoginThrottle();
/**
 * 이메일 단독 스로틀 — IP 를 바꿔가며 같은 계정을 노리는 분산 시도를 막는다.
 * 정상 사용자 잠금 피해를 줄이기 위해 IP+이메일보다 높은 한도를 쓴다.
 */
export const LOGIN_EMAIL_FAIL_MAX = 20;
export const loginEmailThrottle = new LoginThrottle(LOGIN_EMAIL_FAIL_MAX);

/** 회원가입·비밀번호 재설정 IP Rate Limit (계정 생성 스팸·토큰 대입 방지) */
export const AUTH_IP_RATE_WINDOW_MS = 10 * 60 * 1000;
export const SIGNUP_IP_RATE_MAX = 20;
export const RESET_IP_RATE_MAX = 10;
export const signupIpRateLimiter = new IpRateLimiter(SIGNUP_IP_RATE_MAX, AUTH_IP_RATE_WINDOW_MS);
export const resetIpRateLimiter = new IpRateLimiter(RESET_IP_RATE_MAX, AUTH_IP_RATE_WINDOW_MS);

/** 테스트 격리용: 인증 관련 메모리 스로틀/리미터 전체 초기화 */
export function resetAuthRateLimitsForTests(): void {
  loginThrottle.reset();
  loginEmailThrottle.reset();
  signupIpRateLimiter.reset();
  resetIpRateLimiter.reset();
}

export async function signupUser(
  emailInput: string,
  password: string,
  nicknameInput?: string,
): Promise<AuthUser> {
  const email = normalizeEmail(emailInput);
  if (!validatePasswordStrength(password)) {
    throw new Step3ApiError(
      "VALIDATION_ERROR",
      400,
      "비밀번호는 8자 이상이며 영문과 숫자를 모두 포함해야 해요.",
    );
  }

  const db = getDb();
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email) as
    | { id: string }
    | undefined;
  if (existing) {
    throw new Step3ApiError("EMAIL_ALREADY_EXISTS", 409, "이미 가입된 이메일이에요.");
  }

  const userId = crypto.randomUUID();
  const now = new Date().toISOString();
  const passwordHash = await hashPassword(password);
  const nickname =
    nicknameInput && nicknameInput.trim().length >= 2 && nicknameInput.trim().length <= 20
      ? nicknameInput.trim()
      : deriveDefaultNickname(email);

  db.exec("BEGIN");
  try {
    db.prepare("INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)").run(
      userId,
      email,
      passwordHash,
      now,
    );
    db.prepare(
      `INSERT INTO profiles (id, nickname, created_at, updated_at)
       VALUES (?, ?, ?, ?)`,
    ).run(userId, nickname, now, now);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return { id: userId, email };
}

export async function authenticateUser(
  emailInput: string,
  password: string,
  throttleKey: string,
): Promise<AuthUser> {
  const email = normalizeEmail(emailInput);
  const key = `${throttleKey}:${email}`;
  const emailKey = `email:${email}`;
  const ipCheck = loginThrottle.check(key);
  const check = ipCheck.allowed ? loginEmailThrottle.check(emailKey) : ipCheck;
  if (!check.allowed) {
    throw new Step3ApiError(
      "RATE_LIMITED",
      429,
      `로그인 시도가 너무 많아요. ${check.retryAfterSec}초 후 다시 시도해 주세요.`,
      check.retryAfterSec,
    );
  }

  const db = getDb();
  const row = db
    .prepare("SELECT id, email, password_hash FROM users WHERE email = ?")
    .get(email) as { id: string; email: string; password_hash: string } | undefined;

  let passwordOk = false;
  if (row) {
    passwordOk = await verifyPassword(password, row.password_hash);
  } else {
    await verifyPassword(password, await getDummyHash());
  }
  if (!row || !passwordOk) {
    loginThrottle.recordFailure(key);
    loginEmailThrottle.recordFailure(emailKey);
    throw new Step3ApiError("INVALID_CREDENTIALS", 401, "이메일 또는 비밀번호가 올바르지 않아요.");
  }

  loginThrottle.clear(key);
  loginEmailThrottle.clear(emailKey);
  return { id: row.id, email: row.email };
}

export function createSession(userId: string): { token: string; expiresAt: string } {
  const token = randomBytes(32).toString("hex");
  const tokenHash = sha256(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();
  const db = getDb();
  db.prepare(
    "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
  ).run(tokenHash, userId, expiresAt, now.toISOString());
  return { token, expiresAt };
}

export function parseCookieToken(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${SESSION_COOKIE_NAME}=`)) {
      const value = trimmed.slice(SESSION_COOKIE_NAME.length + 1).trim();
      return value ? decodeURIComponent(value) : null;
    }
  }
  return null;
}

export function getSessionUser(req: Request): AuthUser | null {
  const token = parseCookieToken(req.headers.get("cookie"));
  if (!token) return null;

  const db = getDb();
  const tokenHash = sha256(token);
  const row = db
    .prepare(
      `SELECT u.id, u.email, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
    )
    .get(tokenHash) as { id: string; email: string; expires_at: string } | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    return null;
  }

  return { id: row.id, email: row.email };
}

export function requireSessionUser(req: Request): AuthUser {
  const user = getSessionUser(req);
  if (!user) {
    throw new Step3ApiError("UNAUTHORIZED", 401, "로그인이 필요해요.");
  }
  return user;
}

export function deleteSessionByRequest(req: Request): void {
  const token = parseCookieToken(req.headers.get("cookie"));
  if (!token) return;
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token));
}

/**
 * Secure 쿠키 여부. 기본값은 프로덕션에서 켜짐이며, COOKIE_SECURE=false 로만 끌 수 있다
 * (HTTPS 없는 테스트 서버 등). 개발 환경에서는 COOKIE_SECURE=true 로 켤 수 있다.
 */
export function shouldUseSecureCookie(env: Record<string, string | undefined> = process.env): boolean {
  if (env.COOKIE_SECURE === "false") return false;
  if (env.COOKIE_SECURE === "true") return true;
  return env.NODE_ENV === "production";
}

export function buildSessionCookieHeader(token: string): string {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  const secure = shouldUseSecureCookie() ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function buildClearSessionCookieHeader(): string {
  const secure = shouldUseSecureCookie() ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export function createPasswordResetToken(emailInput: string): { token: string | null } {
  const email = normalizeEmail(emailInput);
  const db = getDb();
  const user = db.prepare("SELECT id FROM users WHERE email = ?").get(email) as
    | { id: string }
    | undefined;
  if (!user) {
    // 이메일 존재 여부를 외부에 노출하지 않음
    return { token: null };
  }
  const token = randomBytes(24).toString("hex");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + RESET_TOKEN_TTL_MS).toISOString();
  db.prepare("DELETE FROM password_resets WHERE user_id = ?").run(user.id);
  db.prepare(
    "INSERT INTO password_resets (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
  ).run(sha256(token), user.id, expiresAt, now.toISOString());
  return { token };
}

export async function confirmPasswordReset(token: string, newPassword: string): Promise<void> {
  if (!validatePasswordStrength(newPassword)) {
    throw new Step3ApiError(
      "VALIDATION_ERROR",
      400,
      "새 비밀번호는 8자 이상이며 영문과 숫자를 모두 포함해야 해요.",
    );
  }
  const db = getDb();
  const tokenHash = sha256(token.trim());
  const row = db
    .prepare("SELECT user_id, expires_at FROM password_resets WHERE token_hash = ?")
    .get(tokenHash) as { user_id: string; expires_at: string } | undefined;

  if (!row || new Date(row.expires_at).getTime() <= Date.now()) {
    throw new Step3ApiError("VALIDATION_ERROR", 400, "재설정 토큰이 유효하지 않거나 만료되었어요.");
  }

  const newHash = await hashPassword(newPassword);
  db.exec("BEGIN");
  try {
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(
      newHash,
      row.user_id,
    );
    db.prepare("DELETE FROM password_resets WHERE user_id = ?").run(row.user_id);
    // 기존 세션 전부 무효화
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(row.user_id);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export async function deleteAccount(userId: string, password: string): Promise<void> {
  const db = getDb();
  const row = db
    .prepare("SELECT password_hash FROM users WHERE id = ?")
    .get(userId) as { password_hash: string } | undefined;

  if (!row) {
    throw new Step3ApiError("NOT_FOUND", 404, "계정을 찾을 수 없어요.");
  }
  if (!(await verifyPassword(password, row.password_hash))) {
    throw new Step3ApiError("INVALID_CREDENTIALS", 401, "비밀번호가 일치하지 않아요.");
  }

  // ON DELETE CASCADE 로 sessions, password_resets, profiles, saved_recipes, scan_histories 모두 삭제
  db.prepare("DELETE FROM users WHERE id = ?").run(userId);
}
