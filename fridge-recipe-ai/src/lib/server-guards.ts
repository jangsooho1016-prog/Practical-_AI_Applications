import { createHash } from "node:crypto";
import {
  ALLOWED_MIME_TYPES,
  CACHE_MAX_ENTRIES,
  CACHE_TTL_MS,
  IP_RATE_LIMIT_MAX_REQUESTS,
  IP_RATE_LIMIT_WINDOW_MS,
  MAX_PAYLOAD_BYTES,
} from "@/lib/constants";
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

/** 슬라이딩 윈도우 IP Rate Limiter */
export class IpRateLimiter {
  private hits = new Map<string, number[]>();
  constructor(
    private max = IP_RATE_LIMIT_MAX_REQUESTS,
    private windowMs = IP_RATE_LIMIT_WINDOW_MS,
  ) {}

  check(ip: string, now = Date.now()): { allowed: boolean; retryAfterSec: number } {
    const recent = (this.hits.get(ip) ?? []).filter((t) => now - t < this.windowMs);
    if (recent.length >= this.max) {
      this.hits.set(ip, recent);
      const retryAfterSec = Math.max(1, Math.ceil((recent[0] + this.windowMs - now) / 1000));
      return { allowed: false, retryAfterSec };
    }
    recent.push(now);
    this.hits.set(ip, recent);
    return { allowed: true, retryAfterSec: 0 };
  }

  reset() {
    this.hits.clear();
  }
}

export interface CachedRecognition {
  isFoodImage: boolean;
  ingredients: Omit<RecognizedIngredient, "id">[];
  notes: string | null;
  model: string;
}

/** 파싱된 결과만 저장하는 TTL/LRU 캐시 (원본 이미지는 저장하지 않음) */
export class RecognitionCache {
  private store = new Map<string, { value: CachedRecognition; expiresAt: number }>();
  constructor(
    private ttlMs = CACHE_TTL_MS,
    private maxEntries = CACHE_MAX_ENTRIES,
  ) {}

  get(hash: string, now = Date.now()): CachedRecognition | null {
    const entry = this.store.get(hash);
    if (!entry) return null;
    if (entry.expiresAt <= now) {
      this.store.delete(hash);
      return null;
    }
    // LRU: 재삽입
    this.store.delete(hash);
    this.store.set(hash, entry);
    return entry.value;
  }

  set(hash: string, value: CachedRecognition, now = Date.now()) {
    this.store.delete(hash);
    this.store.set(hash, { value, expiresAt: now + this.ttlMs });
    while (this.store.size > this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest === undefined) break;
      this.store.delete(oldest);
    }
  }

  get size() {
    return this.store.size;
  }

  clear() {
    this.store.clear();
  }
}

export const ipRateLimiter = new IpRateLimiter();
export const recognitionCache = new RecognitionCache();
