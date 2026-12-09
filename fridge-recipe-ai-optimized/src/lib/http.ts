import { NextResponse } from "next/server";

/**
 * 라우트 공통 HTTP 유틸 (서버 전용).
 */

/** ApiError / RecipeApiError / Step3ApiError 공통 형태 */
export interface CodedHttpError<C extends string = string> {
  code: C;
  status: number;
  message: string;
  retryAfterSec?: number;
}

/** { error: { code, message, retryAfterSec? } } 응답 + Retry-After 헤더 */
export function codedErrorResponse<C extends string>(err: CodedHttpError<C>) {
  const body = {
    error: {
      code: err.code,
      message: err.message,
      ...(err.retryAfterSec !== undefined ? { retryAfterSec: err.retryAfterSec } : {}),
    },
  };
  const headers: Record<string, string> = {};
  if (err.retryAfterSec !== undefined) headers["Retry-After"] = String(err.retryAfterSec);
  return NextResponse.json(body, { status: err.status, headers });
}

/**
 * 프록시 헤더(X-Forwarded-For / X-Real-IP)를 신뢰할지 여부.
 * - TRUST_PROXY=true 이거나 Vercel 런타임(VERCEL=1)일 때만 신뢰한다.
 * - 그 외에는 헤더를 위조해 Rate Limit·로그인 스로틀을 우회할 수 있으므로 무시하고
 *   공용 버킷("local")을 사용한다(보수적으로 더 엄격하게 동작).
 */
export function shouldTrustProxy(env: Record<string, string | undefined> = process.env): boolean {
  return env.TRUST_PROXY === "true" || env.VERCEL === "1";
}

export function getClientIp(
  req: Request,
  env: Record<string, string | undefined> = process.env,
): string {
  if (!shouldTrustProxy(env)) return "local";
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  return realIp ? realIp.slice(0, 64) : "local";
}

/**
 * Content-Length 헤더 기반 1차 크기 검사. 헤더가 없거나(chunked) 숫자가 아니면 null.
 */
export function getDeclaredContentLength(req: Request): number | null {
  const raw = req.headers.get("content-length");
  if (raw === null) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export class BodyTooLargeError extends Error {
  constructor() {
    super("request body too large");
    this.name = "BodyTooLargeError";
  }
}

export class InvalidJsonBodyError extends Error {
  constructor() {
    super("invalid json body");
    this.name = "InvalidJsonBodyError";
  }
}

/**
 * 본문을 텍스트로 읽어 실제 바이트 수까지 검사한 뒤 JSON 파싱한다.
 * Content-Length 가 없는 chunked 요청도 상한을 넘으면 거부한다.
 */
export async function readJsonBodyWithLimit(req: Request, maxBytes: number): Promise<unknown> {
  const declared = getDeclaredContentLength(req);
  if (declared !== null && declared > maxBytes) throw new BodyTooLargeError();

  let text: string;
  try {
    text = await req.text();
  } catch {
    throw new InvalidJsonBodyError();
  }
  if (Buffer.byteLength(text, "utf8") > maxBytes) throw new BodyTooLargeError();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new InvalidJsonBodyError();
  }
}
