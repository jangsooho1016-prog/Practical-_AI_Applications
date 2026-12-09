import { describe, expect, it, vi } from "vitest";
import { recognizeIngredientsWithOpenRouter } from "@/lib/openrouter-vision";
import { ApiError } from "@/types/ingredients";

const GOOD = JSON.stringify({
  isFoodImage: true,
  ingredients: [
    { name: "계란", category: "dairy_egg", quantity: "6개", confidence: "high" },
    { name: "대파", category: "vegetable", quantity: "1단", confidence: "high" },
    { name: "김치", category: "processed", quantity: "1통", confidence: "medium" },
    { name: "두부", category: "processed", quantity: null, confidence: "low" },
    { name: "양파", category: "vegetable", quantity: "2개", confidence: "high" },
  ],
  notes: null,
});

const ENV = {
  OPENROUTER_API_KEY: "sk-or-test",
  OPENROUTER_SITE_URL: "http://localhost:3000",
  OPENROUTER_APP_TITLE: "FridgeChef AI",
};

function ok(content: string, model = "google/gemma-3-27b-it:free") {
  return new Response(JSON.stringify({ model, choices: [{ message: { content } }] }), { status: 200 });
}

function run(fetchImpl: typeof fetch, env: Record<string, string | undefined> = ENV, extra = {}) {
  return recognizeIngredientsWithOpenRouter({
    imageDataUrl: "data:image/jpeg;base64,AAAA",
    fetchImpl,
    sleepImpl: async () => undefined,
    env,
    ...extra,
  });
}

async function codeOf(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    if (e instanceof ApiError) return { code: e.code, retryAfterSec: e.retryAfterSec };
    throw e;
  }
  return null;
}

describe("recognizeIngredientsWithOpenRouter", () => {
  it("T1-01: 정상 응답을 파싱하고 user 단일 메시지(텍스트+image_url)로 호출한다", async () => {
    const fetchMock = vi.fn(async () => ok(GOOD));
    const result = await run(fetchMock as unknown as typeof fetch);
    expect(result.ingredients.length).toBeGreaterThanOrEqual(5);
    expect(result.retried).toBe(false);
    expect(result.model).toBe("google/gemma-3-27b-it:free");

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe("google/gemma-3-27b-it:free");
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0].role).toBe("user");
    expect(body.messages.some((m: { role: string }) => m.role === "system")).toBe(false);
    expect(body).not.toHaveProperty("response_format");
    const parts = body.messages[0].content;
    expect(parts[0].type).toBe("text");
    expect(parts[1]).toEqual({ type: "image_url", image_url: { url: "data:image/jpeg;base64,AAAA" } });

    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer sk-or-test");
    expect(headers["HTTP-Referer"]).toBe("http://localhost:3000");
    expect(headers["X-Title"]).toBe("FridgeChef AI");
  });

  it("T1-05: 깨진 JSON 후 재시도에서 정상이면 retried=true", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(ok("이건 JSON이 아님"))
      .mockResolvedValueOnce(ok(GOOD));
    const result = await run(fetchMock as unknown as typeof fetch);
    expect(result.retried).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondBody = JSON.parse((fetchMock.mock.calls[1][1] as RequestInit).body as string);
    expect(secondBody.messages[0].content[0].text).toContain("유효한 JSON 형식이 아니었습니다");
  });

  it("T1-06: 두 번 모두 깨지면 PARSE_ERROR", async () => {
    const fetchMock = vi.fn(async () => ok("{broken"));
    const res = await codeOf(run(fetchMock as unknown as typeof fetch));
    expect(res?.code).toBe("PARSE_ERROR");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("T1-07: 429 + Retry-After(>3초) 는 즉시 RATE_LIMITED", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 429, headers: { "retry-after": "30" } }));
    const res = await codeOf(run(fetchMock as unknown as typeof fetch));
    expect(res).toEqual({ code: "RATE_LIMITED", retryAfterSec: 30 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("429 (Retry-After 없음) 는 1회 대기 후 재시도하여 성공할 수 있다", async () => {
    const sleep = vi.fn(async () => undefined);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 429 }))
      .mockResolvedValueOnce(ok(GOOD));
    const result = await recognizeIngredientsWithOpenRouter({
      imageDataUrl: "data:image/jpeg;base64,AAAA",
      fetchImpl: fetchMock as unknown as typeof fetch,
      sleepImpl: sleep,
      env: ENV,
    });
    expect(result.ingredients.length).toBe(5);
    expect(sleep).toHaveBeenCalledWith(1500);
  });

  it("429/503 에서 폴백 모델이 설정되어 있으면 폴백 모델로 호출한다", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 503 }))
      .mockResolvedValueOnce(ok(GOOD, "fallback/model:free"));
    const result = await run(fetchMock as unknown as typeof fetch, {
      ...ENV,
      OPENROUTER_VISION_FALLBACK_MODEL: "fallback/model:free",
    });
    expect(result.model).toBe("fallback/model:free");
    expect(JSON.parse((fetchMock.mock.calls[1][1] as RequestInit).body as string).model).toBe("fallback/model:free");
  });

  it("503 지속 시 UPSTREAM_MODEL_ERROR", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 503 }));
    const res = await codeOf(run(fetchMock as unknown as typeof fetch));
    expect(res?.code).toBe("UPSTREAM_MODEL_ERROR");
  });

  it("타임아웃(AbortError) 은 UPSTREAM_MODEL_ERROR", async () => {
    const fetchMock = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const err = new Error("aborted");
            err.name = "AbortError";
            reject(err);
          });
        }),
    );
    const res = await codeOf(run(fetchMock as unknown as typeof fetch, ENV, { timeoutMs: 20 }));
    expect(res?.code).toBe("UPSTREAM_MODEL_ERROR");
  });

  it("API 키가 없거나 placeholder 이면 UPSTREAM_MODEL_ERROR", async () => {
    const fetchMock = vi.fn();
    expect((await codeOf(run(fetchMock as unknown as typeof fetch, {})))?.code).toBe("UPSTREAM_MODEL_ERROR");
    expect(
      (await codeOf(run(fetchMock as unknown as typeof fetch, { OPENROUTER_API_KEY: "sk-or-v1-your-api-key-here" })))?.code,
    ).toBe("UPSTREAM_MODEL_ERROR");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("404 발생 시 폴백 모델로 전환하고, 폴백 미설정 시 모델 안내 메시지를 반환한다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fetchFallback = vi
      .fn()
      .mockResolvedValueOnce(new Response('{"error":"unavailable"}', { status: 404 }))
      .mockResolvedValueOnce(ok(GOOD, "openrouter/free"));
    const res = await run(fetchFallback as unknown as typeof fetch, {
      ...ENV,
      OPENROUTER_VISION_FALLBACK_MODEL: "openrouter/free",
    });
    expect(res.model).toBe("openrouter/free");

    const fetch404 = vi.fn(async () => new Response('{"error":"unavailable"}', { status: 404 }));
    await expect(run(fetch404 as unknown as typeof fetch, ENV)).rejects.toThrow(
      "OPENROUTER_VISION_MODEL",
    );
    expect(fetch404).toHaveBeenCalledTimes(1);
  });
});
