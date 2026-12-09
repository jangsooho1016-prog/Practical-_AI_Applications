import { createHash } from "node:crypto";
import {
  ALLOWED_MIME_TYPES,
  CACHE_MAX_ENTRIES,
  CACHE_TTL_MS,
  IP_RATE_LIMIT_MAX_REQUESTS,
  IP_RATE_LIMIT_WINDOW_MS,
  MAX_PAYLOAD_BYTES,
} from "@/lib/constants";
import { TtlLruCache } from "@/lib/ttl-cache";
import { ApiError, type RecognizedIngredient } from "@/types/ingredients";

const DATA_URL_REGEX = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/;

function hasPrefix(bytes: Buffer, prefix: number[]): boolean {
  return prefix.every((value, i) => bytes[i] === value);
}

function detectMime(bytes: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (bytes.length < 12) return null;
  if (hasPrefix(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (hasPrefix(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export interface ValidatedImage {
  dataUrl: string;
  mime: string;
  bytes: number;
  hash: string; // sha256:<hex>
}

/** MIME / 매직 바이트 / 용량 검증 + 서버 SHA-256 해시 */
export function validateImageDataUrl(dataUrl: string): ValidatedImage {
  const match = DATA_URL_REGEX.exec(dataUrl);
  if (!match || !(ALLOWED_MIME_TYPES as readonly string[]).includes(match[1].replace("jpg", "jpeg"))) {
    throw new ApiError("INVALID_FILE_TYPE", 400, "JPG, PNG, WebP 형식의 이미지만 사용할 수 있어요.");
  }
  const buffer = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
  if (buffer.length > MAX_PAYLOAD_BYTES) {
    throw new ApiError("FILE_TOO_LARGE", 413, "이미지 용량이 너무 커요. 더 작은 사진을 사용해 주세요.");
  }
  const detected = detectMime(buffer);
  if (!detected) {
    throw new ApiError("INVALID_FILE_TYPE", 400, "올바른 이미지 파일이 아니에요. JPG, PNG, WebP만 가능해요.");
  }
  const hash = `sha256:${createHash("sha256").update(buffer).digest("hex")}`;
  return { dataUrl, mime: detected, bytes: buffer.length, hash };
}

/** 슬라이딩 윈도우 IP Rate Limiter (만료 항목 주기 정리로 메모리 누수 방지) */
export class IpRateLimiter {
  private hits = new Map<string, number[]>();
  private lastSweepAt = 0;
  constructor(
    private max = IP_RATE_LIMIT_MAX_REQUESTS,
    private windowMs = IP_RATE_LIMIT_WINDOW_MS,
    private maxKeys = 10_000,
  ) {}

  check(ip: string, now = Date.now()): { allowed: boolean; retryAfterSec: number } {
    this.sweep(now);
    const recent = (this.hits.get(ip) ?? []).filter((t) => now - t < this.windowMs);
    if (recent.length >= this.max) {
      this.hits.set(ip, recent);
      const retryAfterSec = Math.max(1, Math.ceil((recent[0] + this.windowMs - now) / 1000));
      return { allowed: false, retryAfterSec };
    }
    recent.push(now);
    // 재삽입해 Map 순서를 최근 사용 순으로 유지 (maxKeys 초과 시 오래된 키부터 제거)
    this.hits.delete(ip);
    this.hits.set(ip, recent);
    while (this.hits.size > this.maxKeys) {
      const oldest = this.hits.keys().next().value;
      if (oldest === undefined) break;
      this.hits.delete(oldest);
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  /** 윈도우당 최대 1회, 윈도우가 지난 키를 삭제한다. */
  private sweep(now: number) {
    if (now - this.lastSweepAt < this.windowMs) return;
    this.lastSweepAt = now;
    for (const [key, times] of this.hits) {
      const last = times[times.length - 1];
      if (last === undefined || now - last >= this.windowMs) this.hits.delete(key);
    }
  }

  get size() {
    return this.hits.size;
  }

  reset() {
    this.hits.clear();
    this.lastSweepAt = 0;
  }
}

export interface CachedRecognition {
  isFoodImage: boolean;
  ingredients: Omit<RecognizedIngredient, "id">[];
  notes: string | null;
  model: string;
}

/** 파싱된 결과만 저장하는 TTL/LRU 캐시 (원본 이미지는 저장하지 않음) */
export class RecognitionCache extends TtlLruCache<CachedRecognition> {
  constructor(ttlMs = CACHE_TTL_MS, maxEntries = CACHE_MAX_ENTRIES) {
    super(ttlMs, maxEntries);
  }
}

export const ipRateLimiter = new IpRateLimiter();
export const recognitionCache = new RecognitionCache();
