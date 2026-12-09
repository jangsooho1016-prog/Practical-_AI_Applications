import type {
  CookingLevel,
  DietType,
  PreferredCuisine,
  SavedRecipeSort,
} from "@/types/profile";

export const SESSION_COOKIE_NAME = "fridgechef_session";
export const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14일
export const RESET_TOKEN_TTL_MS = 30 * 60 * 1000; // 30분

export const MAX_SAVED_RECIPES_PER_USER = 500;
export const MAX_SCAN_HISTORIES_PER_USER = 20;
export const SOFT_DELETE_RETENTION_DAYS = 7;

export const LOGIN_FAIL_MAX = 5;
export const LOGIN_FAIL_WINDOW_MS = 10 * 60 * 1000;
export const LOGIN_LOCKOUT_SEC = 60;

/** 프로필 알레르기·비선호 재료 입력 상한 (서버 profilePatchSchema 와 동일: 최대 30개, 각 30자) */
export const PROFILE_MAX_TAG_ITEMS = 30;
export const PROFILE_MAX_TAG_LENGTH = 30;

export const PENDING_SAVE_STORAGE_KEY = "fridgechef_pending_save";
export const SAVED_PAGE_LIMIT = 12;

export const DIET_TYPE_OPTIONS: { value: DietType; label: string }[] = [
  { value: "general", label: "일반" },
  { value: "vegetarian", label: "채식" },
  { value: "vegan", label: "비건" },
  { value: "pescatarian", label: "페스코" },
  { value: "low_carb", label: "저탄수" },
  { value: "other", label: "기타" },
];

export const COOKING_LEVEL_OPTIONS: { value: CookingLevel; label: string; desc: string }[] = [
  { value: "beginner", label: "초보", desc: "쉽고 간단한 레시피 우선" },
  { value: "intermediate", label: "중급", desc: "일반 가정식 수준" },
  { value: "advanced", label: "고급", desc: "난이도 상관없이 추천" },
];

export const PREFERRED_CUISINE_OPTIONS: { value: PreferredCuisine; label: string }[] = [
  { value: "korean", label: "한식" },
  { value: "western", label: "양식" },
  { value: "chinese", label: "중식" },
  { value: "japanese", label: "일식" },
  { value: "snack", label: "간식·안주" },
];

export const SAVED_SORT_OPTIONS: { value: SavedRecipeSort; label: string }[] = [
  { value: "recent", label: "최근 저장순" },
  { value: "cooked", label: "최근 요리순" },
  { value: "rating", label: "별점순" },
  { value: "time", label: "조리 시간순" },
];
