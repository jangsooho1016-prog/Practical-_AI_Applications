import type { ConfirmedIngredient } from "@/types/ingredients";

export type CookTimeOption = 15 | 30 | 60 | null; // null = 제한 없음
export type DifficultyOption = "easy" | "medium" | "any";
export type RecipeDifficulty = "easy" | "medium" | "hard";
export type CuisineOption = "korean" | "western" | "chinese" | "japanese" | "snack" | "any";
export type RecipeCuisine = "korean" | "western" | "chinese" | "japanese" | "snack" | "other";

export interface RecipePreferences {
  maxTimeMinutes: CookTimeOption;
  difficulty: DifficultyOption;
  cuisine: CuisineOption;
  servings: 1 | 2 | 3 | 4;
  excludedIngredients: string[]; // 알레르기 + 기피 재료
  assumePantry: boolean; // 기본 양념 보유 가정
  extraInstructions?: string[]; // 프리셋에서 파생된 추가 지시
}

export interface RecipeIngredientItem {
  name: string;
  amount: string; // "2큰술", "1개" 등
  type: "owned" | "pantry" | "missing";
}

export interface RecipeStep {
  order: number;
  instruction: string;
  timerMinutes: number | null;
}

/** 3단계 saved_recipes.recipe_data 에 그대로 저장되는 구조 */
export interface GeneratedRecipe {
  schemaVersion: 1;
  tempId: string; // 서버 생성 UUID (저장 전 임시 식별자)
  title: string;
  summary: string;
  cuisine: RecipeCuisine;
  difficulty: RecipeDifficulty;
  totalTimeMinutes: number;
  servings: number;
  estimatedCaloriesPerServing: number | null;
  ingredients: RecipeIngredientItem[];
  steps: RecipeStep[];
  substitutions: { ingredient: string; alternative: string }[];
  tips: string[];
  matchRate: number; // 0~100, 서버 계산
  missingCount: number; // 서버 계산
}

export interface GenerateRecipesRequest {
  ingredients: ConfirmedIngredient[];
  preferences: RecipePreferences;
  excludeTitles?: string[];
}

export interface GenerateRecipesResponse {
  recipes: GeneratedRecipe[];
  partial: boolean; // 3개 미만일 때 true
  meta: {
    model: string; // 실제 사용 모델
    latencyMs: number;
    retried: boolean;
    jsonModeFallback: boolean; // response_format 제거 폴백 여부
    cached: boolean;
    generatedAt: string; // ISO 8601
  };
}

export type RecipeErrorCode =
  | "EMPTY_INGREDIENTS"
  | "VALIDATION_ERROR" // 요청 값이 스키마 상한/형식을 벗어남 (400)
  | "INVALID_REQUEST" // 본문이 JSON 이 아님 (400)
  | "PAYLOAD_TOO_LARGE" // 요청 본문 크기 초과 (413)
  | "ALLERGY_VIOLATION_RETRY_FAILED"
  | "RATE_LIMITED"
  | "TIMEOUT"
  | "UPSTREAM_MODEL_ERROR"
  | "PARSE_ERROR";

export interface RecipeApiErrorResponse {
  error: {
    code: RecipeErrorCode;
    message: string;
    retryAfterSec?: number;
  };
}

export class RecipeApiError extends Error {
  constructor(
    public code: RecipeErrorCode,
    public status: number,
    message: string,
    public retryAfterSec?: number,
  ) {
    super(message);
    this.name = "RecipeApiError";
  }
}

/** 3단계 저장 훅에 전달되는 생성 시점 스냅샷 */
export interface SaveRecipeContext {
  sourceIngredients: ConfirmedIngredient[];
  preferences: RecipePreferences;
  aiModel: string;
}
