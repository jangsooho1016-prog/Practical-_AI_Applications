import { CUISINE_LABELS, DIFFICULTY_LABELS } from "@/lib/recipe-constants";
import type { ConfirmedIngredient } from "@/types/ingredients";
import type { RecipePreferences } from "@/types/recipes";

/** FR-2.3 시스템 프롬프트 (+ 5.1 식품 안전 가열 지침) */
export function buildRecipeSystemPrompt(targetCount = 3): string {
  return `당신은 한국 가정식에 능숙한 요리 전문가이자 레시피 개발자입니다.
사용자가 가진 재료와 조건을 바탕으로 실제로 만들 수 있는 레시피 ${targetCount}개를 추천하세요.

반드시 지켜야 할 규칙:
1. 출력은 아래 JSON 스키마를 따르는 "JSON 객체 하나만" 출력합니다. 설명, 마크다운, 코드펜스 금지.
2. 레시피는 정확히 ${targetCount}개이며, 주재료·조리법·음식 종류가 서로 달라야 합니다.
3. 사용자의 보유 재료를 최대한 활용하고, 추가로 필요한 재료(missing)는 레시피당 최대 3개로 제한합니다. 서로 어울리지 않는 재료는 억지로 섞지 말고 일부 재료만 사용하세요.
4. 제외 재료와 알레르기 재료는 어떤 형태로도(재료, 조리 단계, 대체재료, 팁 포함) 절대 포함하지 않습니다.
5. 기본 양념 보유 가정이 true이면 소금, 설탕, 간장, 식용유, 후추, 고춧가루, 다진 마늘, 참기름 등은 pantry로 분류합니다. false이면 필요한 양념도 missing 또는 owned로 구분합니다.
6. 계량은 큰술/작은술/컵/개/g 등 한국 가정 단위로 구체적으로 작성합니다.
7. excludeTitles에 있는 메뉴와 같거나 매우 비슷한 메뉴는 추천하지 않습니다.
8. 조리 순서는 번호가 있는 구체적 단계로 작성하고, 각 단계는 한두 문장으로 간결하게 씁니다. 육류·가금류·계란·해산물 등 가열이 필요한 식재료는 속까지 충분히 익히도록 명시하세요.
9. 조리 시간, 난이도, 인분 조건을 반드시 지킵니다.
10. 칼로리는 1인분 기준 추정 정수이며 알 수 없으면 null로 둡니다.

출력 JSON 스키마:
{
  "recipes": [
    {
      "title": string,
      "summary": string,
      "cuisine": "korean" | "western" | "chinese" | "japanese" | "snack" | "other",
      "difficulty": "easy" | "medium" | "hard",
      "totalTimeMinutes": number,
      "servings": number,
      "estimatedCaloriesPerServing": number | null,
      "ingredients": [
        { "name": string, "amount": string, "type": "owned" | "pantry" | "missing" }
      ],
      "steps": [ { "order": number, "instruction": string, "timerMinutes": number | null } ],
      "substitutions": [ { "ingredient": string, "alternative": string } ],
      "tips": [ string ]
    }
  ]
}`;
}

export interface RecipeUserPromptInput {
  ingredients: ConfirmedIngredient[];
  preferences: RecipePreferences;
  excludeTitles?: string[];
  targetCount?: number;
  validationFeedback?: string;
}

export function buildRecipeUserPrompt({
  ingredients,
  preferences,
  excludeTitles = [],
  targetCount = 3,
  validationFeedback,
}: RecipeUserPromptInput): string {
  const ingredientText = ingredients
    .map((item) => (item.quantity ? `${item.name} ${item.quantity}` : item.name))
    .join(", ");

  const timeLabel =
    preferences.maxTimeMinutes === null ? "제한 없음" : `${preferences.maxTimeMinutes}분`;
  const difficultyLabel =
    preferences.difficulty === "any" ? "상관없음" : DIFFICULTY_LABELS[preferences.difficulty];
  const cuisineLabel =
    preferences.cuisine === "any" ? "상관없음" : CUISINE_LABELS[preferences.cuisine];
  const excludedLabel =
    preferences.excludedIngredients.length > 0
      ? preferences.excludedIngredients.join(", ")
      : "없음";

  const lines: string[] = [
    `보유 재료: ${ingredientText}`,
    "조건:",
    `- 최대 조리 시간: ${timeLabel}`,
    `- 난이도: ${difficultyLabel}`,
    `- 음식 종류: ${cuisineLabel}`,
    `- 인분: ${preferences.servings}`,
    `- 제외 재료/알레르기: ${excludedLabel}`,
    `- 기본 양념 보유 가정: ${preferences.assumePantry}`,
  ];

  if (preferences.extraInstructions && preferences.extraInstructions.length > 0) {
    lines.push(`- 추가 지시: ${preferences.extraInstructions.join(", ")}`);
  }
  if (excludeTitles.length > 0) {
    lines.push(`이미 추천한 메뉴(중복 금지): ${excludeTitles.join(", ")}`);
  }

  lines.push(`위 조건에 맞는 레시피 ${targetCount}개를 JSON으로만 출력하세요.`);

  if (validationFeedback) {
    lines.push("", `주의: ${validationFeedback}`);
  }

  return lines.join("\n");
}
