export type IngredientCategory =
  | "vegetable"
  | "fruit"
  | "meat"
  | "seafood"
  | "dairy_egg"
  | "grain_noodle"
  | "seasoning"
  | "processed"
  | "beverage"
  | "other";

export type Confidence = "high" | "medium" | "low";

/** 모델이 인식한 원본 결과 */
export interface RecognizedIngredient {
  id: string; // UUID
  name: string; // 한국어 표준 명칭
  category: IngredientCategory;
  quantity: string | null; // 예: "3개", "1팩"
  confidence: Confidence;
}

/** 클라이언트 편집 상태용 */
export type EditableIngredient = RecognizedIngredient & {
  source: "ai" | "manual";
};

export interface RecognizeIngredientsResponse {
  isFoodImage: boolean;
  ingredients: RecognizedIngredient[];
  notes: string | null;
  meta: {
    model: string; // 실제 사용된 모델 ID
    latencyMs: number;
    retried: boolean;
    cached: boolean;
  };
}

/** 사용자 검수 후 확정되어 2단계로 전달되는 재료 */
export interface ConfirmedIngredient {
  name: string;
  category: IngredientCategory;
  quantity: string | null;
  source: "ai" | "manual";
}

export type ApiErrorCode =
  | "INVALID_FILE_TYPE"
  | "INVALID_REQUEST" // 본문이 JSON 이 아니거나 필수 필드 누락 (400)
  | "FILE_TOO_LARGE"
  | "NOT_FOOD_IMAGE"
  | "RATE_LIMITED"
  | "UPSTREAM_MODEL_ERROR"
  | "PARSE_ERROR";

export interface ApiErrorResponse {
  error: { code: ApiErrorCode; message: string; retryAfterSec?: number };
}

export class ApiError extends Error {
  constructor(
    public code: ApiErrorCode,
    public status: number,
    message: string,
    public retryAfterSec?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}
