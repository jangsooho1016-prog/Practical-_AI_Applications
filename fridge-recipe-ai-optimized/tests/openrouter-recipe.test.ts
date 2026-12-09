import { describe, expect, it, vi } from "vitest";
import { generateRecipesWithOpenRouter } from "@/lib/openrouter-recipe";
import { DEFAULT_RECIPE_PREFERENCES } from "@/lib/recipe-constants";
import type { ConfirmedIngredient } from "@/types/ingredients";
import { RecipeApiError, type RecipePreferences } from "@/types/recipes";

const INGREDIENTS: ConfirmedIngredient[] = [
  { name: "계란", category: "dairy_egg", quantity: "6개", source: "ai" },
  { name: "김치", category: "processed", quantity: "1통", source: "ai" },
  { name: "대파", category: "vegetable", quantity: "1단", source: "ai" },
  { name: "두부", category: "processed", quantity: "1모", source: "ai" },
  { name: "참치캔", category: "processed", quantity: "1개", source: "manual" },
  { name: "양파", category: "vegetable", quantity: "2개", source: "ai" },
];

const ENV = {
  OPENROUTER_API_KEY: "sk-or-test",
  OPENROUTER_SITE_URL: "http://localhost:3000",
  OPENROUTER_APP_TITLE: "FridgeChef AI",
};

function makeRecipe(title: string, extraIngredient?: { name: string; amount: string; type: "owned" | "pantry" | "missing" }) {
  return {
    title,
    summary: `${title} 한 줄 요약`,
    cuisine: "korean",
    difficulty: "easy",
    totalTimeMinutes: 15,
    servings: 2,
    estimatedCaloriesPerServing: 450,
    ingredients: [
      { name: "김치", amount: "1컵", type: "owned" },
      { name: "계란", amount: "2개", type: "owned" },
      { name: "간장", amount: "1큰술", type: "pantry" },
      ...(extraIngredient ? [extraIngredient] : []),
    ],
    steps: [{ order: 1, instruction: "재료를 팬에 볶아 충분히 익힌다.", timerMinutes: 5 }],
    substitutions: [],
    tips: ["센 불에서 볶아주세요."],
  };
}

function okResponse(recipes: unknown[], model = "deepseek/deepseek-chat-v3.1:free") {
  return new Response(
    JSON.stringify({ model, choices: [{ message: { content: JSON.stringify({ recipes }) } }] }),
    { status: 200 },
  );
}

function okRaw(content: string, model = "deepseek/deepseek-chat-v3.1:free") {
  return new Response(JSON.stringify({ model, choices: [{ message: { content } }] }), {
    status: 200,
  });
}

async function catchApiError(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    if (e instanceof RecipeApiError) return { code: e.code, status: e.status, retryAfterSec: e.retryAfterSec };
    throw e;
  }
  return null;
}

describe("generateRecipesWithOpenRouter", () => {
  it("T2-01: deepseek/deepseek-chat-v3.1:free를 호출하고 3종 유효 레시피와 매칭률을 반환한다", async () => {
    const fetchMock = vi.fn(async () =>
      okResponse([
        makeRecipe("참치김치덮밥"),
        makeRecipe("두부김치볶음"),
        makeRecipe("대파계란국"),
      ]),
    );

    const res = await generateRecipesWithOpenRouter({
      ingredients: INGREDIENTS,
      preferences: DEFAULT_RECIPE_PREFERENCES,
      fetchImpl: fetchMock as unknown as typeof fetch,
      sleepImpl: async () => undefined,
      env: ENV,
    });

    expect(res.recipes).toHaveLength(3);
    expect(res.partial).toBe(false);
    expect(res.model).toBe("deepseek/deepseek-chat-v3.1:free");
    expect(res.jsonModeFallback).toBe(false);
    expect(res.retried).toBe(false);
    expect(res.recipes[0].schemaVersion).toBe(1);
    expect(res.recipes[0].matchRate).toBe(100);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe("deepseek/deepseek-chat-v3.1:free");
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.messages.map((m: { role: string }) => m.role)).toEqual(["system", "user"]);
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer sk-or-test");
    expect(headers["HTTP-Referer"]).toBe("http://localhost:3000");
    expect(headers["X-Title"]).toBe("FridgeChef AI");
  });

  it("T2-02: 제외 재료(새우)가 포함된 레시피를 폐기하고 보충 호출로 안전 레시피를 채운다", async () => {
    const prefs: RecipePreferences = {
      ...DEFAULT_RECIPE_PREFERENCES,
      excludedIngredients: ["새우"],
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        okResponse([
          makeRecipe("새우김치볶음밥", { name: "칵테일새우", amount: "5마리", type: "missing" }),
          makeRecipe("두부조림"),
          makeRecipe("계란말이"),
        ]),
      )
      .mockResolvedValueOnce(okResponse([makeRecipe("참치김치찌개")]));

    const res = await generateRecipesWithOpenRouter({
      ingredients: INGREDIENTS,
      preferences: prefs,
      fetchImpl: fetchMock as unknown as typeof fetch,
      sleepImpl: async () => undefined,
      env: ENV,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res.recipes.map((r) => r.title)).toEqual(["두부조림", "계란말이", "참치김치찌개"]);
    expect(res.partial).toBe(false);
  });

  it("T2-02b: 모든 응답이 알레르기 위반이면 422 ALLERGY_VIOLATION_RETRY_FAILED를 반환한다", async () => {
    const prefs: RecipePreferences = {
      ...DEFAULT_RECIPE_PREFERENCES,
      excludedIngredients: ["새우"],
    };
    const fetchMock = vi.fn(async () =>
      okResponse([makeRecipe("새우볶음밥"), makeRecipe("쉬림프파스타"), makeRecipe("대하구이")]),
    );

    const err = await catchApiError(
      generateRecipesWithOpenRouter({
        ingredients: INGREDIENTS,
        preferences: prefs,
        fetchImpl: fetchMock as unknown as typeof fetch,
        sleepImpl: async () => undefined,
        env: ENV,
      }),
    );
    expect(err).toMatchObject({ code: "ALLERGY_VIOLATION_RETRY_FAILED", status: 422 });
  });

  it("T2-03: json_object 파라미터 거부(400) 시 response_format을 제거하고 1회 폴백한다", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{"error":"response_format not supported"}', { status: 400 }))
      .mockResolvedValueOnce(
        okResponse([makeRecipe("메뉴1"), makeRecipe("메뉴2"), makeRecipe("메뉴3")]),
      );

    const res = await generateRecipesWithOpenRouter({
      ingredients: INGREDIENTS,
      preferences: DEFAULT_RECIPE_PREFERENCES,
      fetchImpl: fetchMock as unknown as typeof fetch,
      sleepImpl: async () => undefined,
      env: ENV,
    });

    expect(res.jsonModeFallback).toBe(true);
    expect(res.recipes).toHaveLength(3);
    const secondBody = JSON.parse((fetchMock.mock.calls[1][1] as RequestInit).body as string);
    expect(secondBody).not.toHaveProperty("response_format");
  });

  it("T2-05: 첫 응답 스키마 위반 → 재시도 성공 시 retried=true", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(okRaw("invalid json"))
      .mockResolvedValueOnce(
        okResponse([makeRecipe("메뉴1"), makeRecipe("메뉴2"), makeRecipe("메뉴3")]),
      );

    const res = await generateRecipesWithOpenRouter({
      ingredients: INGREDIENTS,
      preferences: DEFAULT_RECIPE_PREFERENCES,
      fetchImpl: fetchMock as unknown as typeof fetch,
      sleepImpl: async () => undefined,
      env: ENV,
    });

    expect(res.retried).toBe(true);
    expect(res.recipes).toHaveLength(3);
  });

  it("T2-06: 두 번 모두 파싱/스키마 위반이면 PARSE_ERROR", async () => {
    const fetchMock = vi.fn(async () => okRaw("{broken"));
    const err = await catchApiError(
      generateRecipesWithOpenRouter({
        ingredients: INGREDIENTS,
        preferences: DEFAULT_RECIPE_PREFERENCES,
        fetchImpl: fetchMock as unknown as typeof fetch,
        sleepImpl: async () => undefined,
        env: ENV,
      }),
    );
    expect(err).toMatchObject({ code: "PARSE_ERROR", status: 502 });
  });

  it("T2-11: 타임아웃(AbortError) 시 504 TIMEOUT 반환", async () => {
    const fetchMock = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const e = new Error("aborted");
            e.name = "AbortError";
            reject(e);
          });
        }),
    );

    const err = await catchApiError(
      generateRecipesWithOpenRouter({
        ingredients: INGREDIENTS,
        preferences: DEFAULT_RECIPE_PREFERENCES,
        fetchImpl: fetchMock as unknown as typeof fetch,
        sleepImpl: async () => undefined,
        timeoutMs: 20,
        env: ENV,
      }),
    );
    expect(err).toMatchObject({ code: "TIMEOUT", status: 504 });
  });

  it("T2-12: 429 + Retry-After 시 RATE_LIMITED, 503 + 폴백 모델 설정 시 폴백 호출", async () => {
    const fetch429 = vi.fn(
      async () => new Response("{}", { status: 429, headers: { "retry-after": "25" } }),
    );
    const err = await catchApiError(
      generateRecipesWithOpenRouter({
        ingredients: INGREDIENTS,
        preferences: DEFAULT_RECIPE_PREFERENCES,
        fetchImpl: fetch429 as unknown as typeof fetch,
        sleepImpl: async () => undefined,
        env: ENV,
      }),
    );
    expect(err).toEqual({ code: "RATE_LIMITED", status: 429, retryAfterSec: 25 });

    const fetchFallback = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 503 }))
      .mockResolvedValueOnce(
        okResponse([makeRecipe("메뉴1"), makeRecipe("메뉴2"), makeRecipe("메뉴3")], "fallback/recipe:free"),
      );
    const res = await generateRecipesWithOpenRouter({
      ingredients: INGREDIENTS,
      preferences: DEFAULT_RECIPE_PREFERENCES,
      fetchImpl: fetchFallback as unknown as typeof fetch,
      sleepImpl: async () => undefined,
      env: { ...ENV, OPENROUTER_RECIPE_FALLBACK_MODEL: "fallback/recipe:free" },
    });
    expect(res.model).toBe("fallback/recipe:free");
  });

  it("404 발생 시 폴백 모델로 전환하고, 폴백 미설정 시 모델 안내 메시지를 반환한다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fetchFallback = vi
      .fn()
      .mockResolvedValueOnce(new Response('{"error":"unavailable"}', { status: 404 }))
      .mockResolvedValueOnce(
        okResponse([makeRecipe("메뉴1"), makeRecipe("메뉴2"), makeRecipe("메뉴3")], "openrouter/free"),
      );
    const res = await generateRecipesWithOpenRouter({
      ingredients: INGREDIENTS,
      preferences: DEFAULT_RECIPE_PREFERENCES,
      fetchImpl: fetchFallback as unknown as typeof fetch,
      sleepImpl: async () => undefined,
      env: { ...ENV, OPENROUTER_RECIPE_FALLBACK_MODEL: "openrouter/free" },
    });
    expect(res.model).toBe("openrouter/free");

    const fetch404 = vi.fn(async () => new Response('{"error":"unavailable"}', { status: 404 }));
    await expect(
      generateRecipesWithOpenRouter({
        ingredients: INGREDIENTS,
        preferences: DEFAULT_RECIPE_PREFERENCES,
        fetchImpl: fetch404 as unknown as typeof fetch,
        sleepImpl: async () => undefined,
        env: ENV,
      }),
    ).rejects.toThrow("OPENROUTER_RECIPE_MODEL");
    expect(fetch404).toHaveBeenCalledTimes(1);
  });
  it("#3 남은 예산이 부족하면 보충 호출을 건너뛰고 부분 결과를 반환한다", async () => {
    const fetchMock = vi.fn(async () => okResponse([makeRecipe("메뉴1")]));
    const res = await generateRecipesWithOpenRouter({
      ingredients: INGREDIENTS,
      preferences: DEFAULT_RECIPE_PREFERENCES,
      fetchImpl: fetchMock as unknown as typeof fetch,
      sleepImpl: async () => undefined,
      deadlineMs: 1_000, // 최소 호출 예산(8초)보다 작음
      env: ENV,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res.partial).toBe(true);
    expect(res.recipes).toHaveLength(1);
  });

  it("#25 파라미터와 무관한 400 은 폴백 재호출하지 않는다", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fetchMock = vi.fn(
      async () => new Response('{"error":{"message":"context length exceeded"}}', { status: 400 }),
    );
    const err = await catchApiError(
      generateRecipesWithOpenRouter({
        ingredients: INGREDIENTS,
        preferences: DEFAULT_RECIPE_PREFERENCES,
        fetchImpl: fetchMock as unknown as typeof fetch,
        sleepImpl: async () => undefined,
        env: ENV,
      }),
    );
    expect(err).toMatchObject({ code: "UPSTREAM_MODEL_ERROR" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
