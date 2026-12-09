import type { ConfirmedIngredient } from "@/types/ingredients";
import type {
  GeneratedRecipe,
  RecipeCuisine,
  RecipeDifficulty,
  RecipePreferences,
} from "@/types/recipes";

export type DietType =
  | "general"
  | "vegetarian"
  | "vegan"
  | "pescatarian"
  | "low_carb"
  | "other";

export type CookingLevel = "beginner" | "intermediate" | "advanced";

export type PreferredCuisine = "korean" | "western" | "chinese" | "japanese" | "snack";

export type SavedRecipeSort = "recent" | "cooked" | "rating" | "time";

export interface AuthUser {
  id: string;
  email: string;
}

export interface UserProfile {
  id: string;
  nickname: string;
  dietType: DietType;
  allergies: string[];
  dislikedIngredients: string[];
  preferredCuisines: PreferredCuisine[];
  defaultServings: 1 | 2 | 3 | 4;
  cookingLevel: CookingLevel;
  assumePantry: boolean;
  saveScanHistory: boolean;
  onboardingCompleted: boolean;
  createdAt: string;
  updatedAt: string;
}

/** 목록 응답용 (recipeData 제외 — PRD 5.2) */
export interface SavedRecipeSummary {
  id: string;
  title: string;
  summary: string;
  cuisine: RecipeCuisine;
  difficulty: RecipeDifficulty;
  totalTimeMinutes: number;
  servings: number;
  matchRate: number;
  missingCount: number;
  isFavorite: boolean;
  rating: number | null;
  tags: string[];
  cookCount: number;
  lastCookedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SavedRecipeDetail extends SavedRecipeSummary {
  schemaVersion: number;
  recipeData: GeneratedRecipe;
  sourceIngredients: ConfirmedIngredient[] | null;
  preferencesSnapshot: RecipePreferences | null;
  aiModel: string | null;
  memo: string | null;
}

export interface SavedRecipesListResponse {
  items: SavedRecipeSummary[];
  nextCursor: string | null;
  total: number;
}

export interface ScanHistoryItem {
  id: string;
  ingredients: ConfirmedIngredient[];
  createdAt: string;
}

export type Step3ErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "ALREADY_SAVED"
  | "SAVE_LIMIT_EXCEEDED"
  | "EMAIL_ALREADY_EXISTS"
  | "INVALID_CREDENTIALS"
  | "VALIDATION_ERROR"
  | "RATE_LIMITED"
  | "DB_ERROR";

export interface Step3ErrorResponse {
  error: {
    code: Step3ErrorCode;
    message: string;
    retryAfterSec?: number;
  };
}

export class Step3ApiError extends Error {
  constructor(
    public code: Step3ErrorCode,
    public status: number,
    message: string,
    public retryAfterSec?: number,
  ) {
    super(message);
    this.name = "Step3ApiError";
  }
}
