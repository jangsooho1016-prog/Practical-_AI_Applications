import { beforeEach, describe, expect, it } from "vitest";
import {
  IpRateLimiter,
  RecognitionCache,
  validateImageDataUrl,
} from "@/lib/server-guards";
import { ApiError } from "@/types/ingredients";
import { makeDataUrl } from "./helpers";

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    if (e instanceof ApiError) return e.code;
    throw e;
  }
  return undefined;
}

describe("validateImageDataUrl", () => {
  it("JPEG/PNG/WebP 매직 바이트를 통과시키고 sha256 해시를 만든다", () => {
    for (const kind of ["jpeg", "png", "webp"] as const) {
      const v = validateImageDataUrl(makeDataUrl(kind, 100));
      expect(v.mime).toBe(`image/${kind}`);
      expect(v.hash).toMatch(/^sha256:[0-9a-f]{64}$/);
    }
  });

  it("MIME 을 위장한 파일은 INVALID_FILE_TYPE", () => {
    expect(codeOf(() => validateImageDataUrl(makeDataUrl("fake")))).toBe("INVALID_FILE_TYPE");
  });

  it("지원하지 않는 형식/문자열은 INVALID_FILE_TYPE", () => {
    expect(codeOf(() => validateImageDataUrl("data:image/gif;base64,R0lGODlh"))).toBe("INVALID_FILE_TYPE");
    expect(codeOf(() => validateImageDataUrl("not a data url"))).toBe("INVALID_FILE_TYPE");
  });

  it("4MB 초과는 FILE_TOO_LARGE", () => {
    expect(codeOf(() => validateImageDataUrl(makeDataUrl("jpeg", 4 * 1024 * 1024 + 10)))).toBe("FILE_TOO_LARGE");
  });
});

describe("IpRateLimiter", () => {
  it("한도 초과 시 retryAfterSec 을 반환하고 윈도우 이후 다시 허용한다", () => {
    const limiter = new IpRateLimiter(3, 60_000);
    const t0 = 1_000_000;
    expect(limiter.check("1.1.1.1", t0).allowed).toBe(true);
    expect(limiter.check("1.1.1.1", t0 + 1000).allowed).toBe(true);
    expect(limiter.check("1.1.1.1", t0 + 2000).allowed).toBe(true);
    const blocked = limiter.check("1.1.1.1", t0 + 3000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
    expect(limiter.check("2.2.2.2", t0 + 3000).allowed).toBe(true);
    expect(limiter.check("1.1.1.1", t0 + 61_000).allowed).toBe(true);
  });
});

describe("RecognitionCache", () => {
  let cache: RecognitionCache;
  beforeEach(() => {
    cache = new RecognitionCache(5 * 60 * 1000, 2);
  });
  const value = { isFoodImage: true, ingredients: [], notes: null, model: "m" };

  it("TTL 내에는 히트, 이후에는 만료", () => {
    cache.set("a", value, 0);
    expect(cache.get("a", 1000)).toEqual(value);
    expect(cache.get("a", 5 * 60 * 1000 + 1)).toBeNull();
  });

  it("최대 개수를 초과하면 가장 오래된 항목을 제거한다 (LRU)", () => {
    cache.set("a", value, 0);
    cache.set("b", value, 0);
    cache.get("a", 1); // a 를 최근 사용으로
    cache.set("c", value, 2);
    expect(cache.get("b", 3)).toBeNull();
    expect(cache.get("a", 3)).not.toBeNull();
    expect(cache.size).toBe(2);
  });

  it("원본 이미지 데이터를 저장하지 않는다 (결과 필드만 보유)", () => {
    cache.set("a", value, 0);
    expect(Object.keys(cache.get("a", 1)!).sort()).toEqual(["ingredients", "isFoodImage", "model", "notes"]);
  });
});
