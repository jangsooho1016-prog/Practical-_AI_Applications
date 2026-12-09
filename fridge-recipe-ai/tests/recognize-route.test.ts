import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeDataUrl } from "./helpers";

const recognizeMock = vi.fn();
vi.mock("@/lib/openrouter-vision", () => ({
  recognizeIngredientsWithOpenRouter: (...args: unknown[]) => recognizeMock(...args),
}));

import { POST } from "@/app/api/ingredients/recognize/route";
import { ipRateLimiter, recognitionCache } from "@/lib/server-guards";

const FOOD = {
  isFoodImage: true,
  ingredients: [
    { id: "1", name: "계란", category: "dairy_egg", quantity: "6개", confidence: "high" },
    { id: "2", name: "대파", category: "vegetable", quantity: null, confidence: "medium" },
  ],
  notes: null,
  model: "google/gemma-3-27b-it:free",
  retried: false,
};

function req(body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/ingredients/recognize", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("POST /api/ingredients/recognize", () => {
  beforeEach(() => {
    recognizeMock.mockReset();
    ipRateLimiter.reset();
    recognitionCache.clear();
    vi.spyOn(console, "info").mockImplementation(() => undefined);
  });

  it("정상 응답: 200 + 인식 결과 + meta", async () => {
    recognizeMock.mockResolvedValue(FOOD);
    const res = await POST(req({ image: makeDataUrl("jpeg", 50) }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.isFoodImage).toBe(true);
    expect(json.ingredients).toHaveLength(2);
    expect(json.meta).toMatchObject({ model: "google/gemma-3-27b-it:free", retried: false, cached: false });
  });

  it("T1-02: isFoodImage=false 이면 422 NOT_FOOD_IMAGE", async () => {
    recognizeMock.mockResolvedValue({ ...FOOD, isFoodImage: false, ingredients: [] });
    const res = await POST(req({ image: makeDataUrl("png", 50) }));
    expect(res.status).toBe(422);
    expect((await res.json()).error.code).toBe("NOT_FOOD_IMAGE");
  });

  it("잘못된 파일 타입은 400 INVALID_FILE_TYPE (모델 호출 없음)", async () => {
    const res = await POST(req({ image: makeDataUrl("fake") }));
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("INVALID_FILE_TYPE");
    expect(recognizeMock).not.toHaveBeenCalled();
  });

  it("본문이 JSON 이 아니거나 image 가 없으면 400", async () => {
    expect((await POST(req("not json"))).status).toBe(400);
    expect((await POST(req({}))).status).toBe(400);
  });

  it("4MB 초과 이미지는 413 FILE_TOO_LARGE", async () => {
    const res = await POST(req({ image: makeDataUrl("jpeg", 4 * 1024 * 1024 + 10) }));
    expect(res.status).toBe(413);
    expect((await res.json()).error.code).toBe("FILE_TOO_LARGE");
  });

  it("T1-11: 동일 이미지 재요청은 캐시(cached:true), forceRefresh 는 캐시 우회", async () => {
    recognizeMock.mockResolvedValue(FOOD);
    const image = makeDataUrl("jpeg", 80);
    const first = await (await POST(req({ image }))).json();
    expect(first.meta.cached).toBe(false);

    const second = await (await POST(req({ image }))).json();
    expect(second.meta.cached).toBe(true);
    expect(second.ingredients).toHaveLength(2);
    expect(recognizeMock).toHaveBeenCalledTimes(1);

    const forced = await (await POST(req({ image, forceRefresh: true }))).json();
    expect(forced.meta.cached).toBe(false);
    expect(recognizeMock).toHaveBeenCalledTimes(2);
  });

  it("IP Rate Limit 초과 시 429 + Retry-After 헤더", async () => {
    recognizeMock.mockResolvedValue(FOOD);
    let last: Response | null = null;
    for (let i = 0; i < 11; i++) {
      last = await POST(req({ image: makeDataUrl("jpeg", 10 + i) }, { "x-forwarded-for": "9.9.9.9" }));
    }
    expect(last!.status).toBe(429);
    expect(last!.headers.get("retry-after")).toBeTruthy();
    expect((await last!.json()).error.code).toBe("RATE_LIMITED");
  });

  it("로그에 원본 이미지 데이터가 포함되지 않는다", async () => {
    recognizeMock.mockResolvedValue(FOOD);
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const image = makeDataUrl("jpeg", 200);
    await POST(req({ image }));
    const logged = infoSpy.mock.calls.flat().join(" ");
    expect(logged).toContain("sha256:");
    expect(logged).not.toContain(image.split(",")[1]);
  });
});
