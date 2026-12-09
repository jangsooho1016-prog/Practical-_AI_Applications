import { beforeEach, describe, expect, it, vi } from "vitest";

const generateMock = vi.fn();
vi.mock("@/lib/openrouter-recipe", () => ({
  generateRecipesWithOpenRouter: (...args: unknown[]) => generateMock(...args),
}));

import { POST } from "@/app/api/recipes/generate/route";
import { DEFAULT_RECIPE_PREFERENCES } from "@/lib/recipe-constants";
import { recipeCache, recipeIpRateLimiter } from "@/lib/recipe-guards";

const MOCK_RESULT = {
  recipes: [
    {
      schemaVersion: 1 as const,
      tempId: "t1",
      title: "참치김치덮밥",
      summary: "빠른 덮밥",
      cuisine: "korean" as const,
      difficulty: "easy" as const,
      totalTimeMinutes: 15,
      servings: 2,
      estimatedCaloriesPerServing: 520,
      ingredients: [
        { name: "계란", amount: "2개", type: "owned" as const },
        { name: "간장", amount: "1큰술", type: "pantry" as const },
      ],
      steps: [{ order: 1, instruction: "볶는다", timerMinutes: 3 }],
      substitutions: [],
      tips: [],
      matchRate: 100,
      missingCount: 0,
    },
  ],
  partial: false,
  model: "deepseek/deepseek-chat-v3.1:free",
  retried: false,
  jsonModeFallback: false,
};

function makeReq(body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/recipes/generate", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("POST /api/recipes/generate", () => {
  beforeEach(() => {
    generateMock.mockReset();
    recipeCache.clear();
    recipeIpRateLimiter.reset();
    vi.spyOn(console, "info").mockImplementation(() => undefined);
  });

  it("T2-07: 재료가 0개이면 400 EMPTY_INGREDIENTS 반환", async () => {
    const res = await POST(
      makeReq({ ingredients: [], preferences: DEFAULT_RECIPE_PREFERENCES }),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("EMPTY_INGREDIENTS");
    expect(generateMock).not.toHaveBeenCalled();
  });

  it("T2-08: 재료 1개(계란)만으로 정상 생성된다", async () => {
    generateMock.mockResolvedValue(MOCK_RESULT);
    const res = await POST(
      makeReq({
        ingredients: [{ name: "계란", category: "dairy_egg", quantity: "2개", source: "ai" }],
        preferences: DEFAULT_RECIPE_PREFERENCES,
      }),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.recipes).toHaveLength(1);
    expect(json.meta.model).toBe("deepseek/deepseek-chat-v3.1:free");
    expect(json.meta.cached).toBe(false);
  });

  it("T2-09: 동일 입력은 5분 캐시 히트, excludeTitles가 달라지면 캐시 우회 후 재호출한다", async () => {
    generateMock.mockResolvedValue(MOCK_RESULT);
    const payload = {
      ingredients: [{ name: "계란", category: "dairy_egg", quantity: "2개", source: "ai" }],
      preferences: DEFAULT_RECIPE_PREFERENCES,
      excludeTitles: [],
    };

    const first = await (await POST(makeReq(payload))).json();
    expect(first.meta.cached).toBe(false);

    const second = await (await POST(makeReq(payload))).json();
    expect(second.meta.cached).toBe(true);
    expect(generateMock).toHaveBeenCalledTimes(1);

    const third = await (
      await POST(makeReq({ ...payload, excludeTitles: ["참치김치덮밥"] }))
    ).json();
    expect(third.meta.cached).toBe(false);
    expect(generateMock).toHaveBeenCalledTimes(2);
    expect(generateMock.mock.calls[1][0].excludeTitles).toEqual(["참치김치덮밥"]);
  });

  it("재료 60개 초과 시 수동 추가(manual)를 우선하여 60개로 절단한다", async () => {
    generateMock.mockResolvedValue(MOCK_RESULT);
    const ingredients = [
      ...Array.from({ length: 55 }, (_, i) => ({
        name: `AI재료${i}`,
        category: "other",
        quantity: null,
        source: "ai",
      })),
      ...Array.from({ length: 10 }, (_, i) => ({
        name: `수동재료${i}`,
        category: "other",
        quantity: null,
        source: "manual",
      })),
    ];

    const res = await POST(makeReq({ ingredients, preferences: DEFAULT_RECIPE_PREFERENCES }));
    expect(res.status).toBe(200);
    const passed = generateMock.mock.calls[0][0].ingredients as { name: string; source: string }[];
    expect(passed).toHaveLength(60);
    expect(passed.filter((i) => i.source === "manual")).toHaveLength(10);
  });

  it("IP Rate Limit 초과 시 429 RATE_LIMITED와 Retry-After 헤더를 반환한다", async () => {
    generateMock.mockResolvedValue(MOCK_RESULT);
    let last: Response | null = null;
    for (let i = 0; i < 11; i++) {
      last = await POST(
        makeReq(
          {
            ingredients: [{ name: `재료${i}`, category: "other", quantity: null, source: "ai" }],
            preferences: DEFAULT_RECIPE_PREFERENCES,
          },
          { "x-forwarded-for": "8.8.8.8" },
        ),
      );
    }
    expect(last!.status).toBe(429);
    expect(last!.headers.get("retry-after")).toBeTruthy();
    expect((await last!.json()).error.code).toBe("RATE_LIMITED");
  });
});
