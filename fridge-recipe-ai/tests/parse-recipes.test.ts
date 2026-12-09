import { describe, expect, it } from "vitest";
import {
  calculateMatchStats,
  hasExcludedIngredientViolation,
  parseAndNormalizeRecipes,
} from "@/lib/parse-recipes";
import type { GeneratedRecipe } from "@/types/recipes";

function sampleRawRecipe(overrides: Record<string, unknown> = {}) {
  return {
    title: "참치김치덮밥",
    summary: "김치와 참치를 볶아 계란 프라이를 올린 15분 덮밥",
    cuisine: "korean",
    difficulty: "easy",
    totalTimeMinutes: 15,
    servings: 2,
    estimatedCaloriesPerServing: 520,
    ingredients: [
      { name: "김치", amount: "1컵", type: "owned" },
      { name: "참치캔", amount: "1개", type: "owned" },
      { name: "계란", amount: "2개", type: "owned" },
      { name: "간장", amount: "1큰술", type: "pantry" },
      { name: "깨소금", amount: "약간", type: "missing" },
    ],
    steps: [
      { order: 2, instruction: "참치를 넣고 1분 볶는다.", timerMinutes: 1 },
      { order: 1, instruction: "팬에 김치를 중불로 2분 볶는다.", timerMinutes: 2 },
    ],
    substitutions: [{ ingredient: "참치캔", alternative: "두부" }],
    tips: ["신김치면 설탕을 약간 넣으세요."],
    ...overrides,
  };
}

describe("parse-recipes", () => {
  it("T2-04: 코드펜스와 부가 문장이 섞인 JSON 응답을 정상 파싱한다", () => {
    const raw = `추천 결과입니다.\n\`\`\`json\n${JSON.stringify({
      recipes: [sampleRawRecipe()],
    })}\n\`\`\`\n맛있게 드세요!`;

    const recipes = parseAndNormalizeRecipes(raw);
    expect(recipes).toHaveLength(1);
    expect(recipes[0]).toMatchObject({
      schemaVersion: 1,
      title: "참치김치덮밥",
      cuisine: "korean",
      difficulty: "easy",
      matchRate: 75, // owned 3 / (owned 3 + missing 1), pantry 제외
      missingCount: 1,
    });
    expect(recipes[0].tempId).toBeTruthy();
    expect(recipes[0].steps.map((s) => s.order)).toEqual([1, 2]);
    expect(recipes[0].steps[0].instruction).toContain("김치");
  });

  it("matchRate 계산에서 pantry는 분자·분모 모두 제외한다", () => {
    expect(
      calculateMatchStats([
        { name: "김치", amount: "1컵", type: "owned" },
        { name: "계란", amount: "2개", type: "owned" },
        { name: "간장", amount: "1큰술", type: "pantry" },
        { name: "식용유", amount: "1큰술", type: "pantry" },
      ]),
    ).toEqual({ matchRate: 100, missingCount: 0 });

    expect(
      calculateMatchStats([
        { name: "계란", amount: "2개", type: "owned" },
        { name: "양파", amount: "1개", type: "missing" },
        { name: "소금", amount: "약간", type: "pantry" },
      ]),
    ).toEqual({ matchRate: 50, missingCount: 1 });
  });

  it("알 수 없는 enum 값은 안전한 기본값으로 보정한다", () => {
    const raw = JSON.stringify({
      recipes: [
        sampleRawRecipe({
          cuisine: "fusion_unknown",
          difficulty: "impossible",
          ingredients: [{ name: "김치", amount: "1컵", type: "weird" }],
        }),
      ],
    });
    const [recipe] = parseAndNormalizeRecipes(raw);
    expect(recipe.cuisine).toBe("other");
    expect(recipe.difficulty).toBe("medium");
    expect(recipe.ingredients[0].type).toBe("missing");
  });

  it("일부 레시피가 깨져도 유효한 레시피는 살리고, 모두 깨지면 예외를 던진다", () => {
    const partialRaw = JSON.stringify({
      recipes: [{ title: "불완전" }, sampleRawRecipe({ title: "정상 메뉴" })],
    });
    const parsed = parseAndNormalizeRecipes(partialRaw);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].title).toBe("정상 메뉴");

    expect(() => parseAndNormalizeRecipes('{"recipes": [{"title": "불완전"}]}')).toThrow();
    expect(() => parseAndNormalizeRecipes("not json")).toThrow();
  });
});

describe("Safety Guard (hasExcludedIngredientViolation)", () => {
  const base: GeneratedRecipe = parseAndNormalizeRecipes(
    JSON.stringify({ recipes: [sampleRawRecipe()] }),
  )[0];

  it("직접 키워드 및 동의어(새우/쉬림프, 땅콩/피넛버터, 계란/달걀)를 모든 필드에서 탐지한다", () => {
    expect(
      hasExcludedIngredientViolation({ ...base, title: "갈릭 쉬림프 볶음밥" }, ["새우"]),
    ).toBe(true);

    expect(
      hasExcludedIngredientViolation(
        { ...base, substitutions: [{ ingredient: "참치캔", alternative: "피넛버터" }] },
        ["땅콩"],
      ),
    ).toBe(true);

    expect(
      hasExcludedIngredientViolation(
        { ...base, steps: [{ order: 1, instruction: "달걀을 풀어 넣는다.", timerMinutes: null }] },
        ["계란"],
      ),
    ).toBe(true);

    expect(hasExcludedIngredientViolation(base, ["새우", "땅콩"])).toBe(false);
  });

  it("1글자 알레르겐 '밀'은 무관한 단어('비밀')에는 오탐되지 않고 '밀가루'/'파스타'는 차단한다", () => {
    const withSecretTip: GeneratedRecipe = {
      ...base,
      tips: ["맛의 비밀은 센 불에서 빠르게 볶는 것입니다."],
    };
    expect(hasExcludedIngredientViolation(withSecretTip, ["밀"])).toBe(false);

    const withFlour: GeneratedRecipe = {
      ...base,
      ingredients: [...base.ingredients, { name: "밀가루", amount: "2큰술", type: "missing" }],
    };
    expect(hasExcludedIngredientViolation(withFlour, ["밀"])).toBe(true);

    const withPasta: GeneratedRecipe = {
      ...base,
      title: "토마토 파스타",
    };
    expect(hasExcludedIngredientViolation(withPasta, ["밀"])).toBe(true);
  });
});
