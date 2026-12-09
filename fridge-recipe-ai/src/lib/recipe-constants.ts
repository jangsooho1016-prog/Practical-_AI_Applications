import type {
  CookTimeOption,
  CuisineOption,
  DifficultyOption,
  RecipeCuisine,
  RecipeDifficulty,
  RecipePreferences,
} from "@/types/recipes";

export const DEFAULT_RECIPE_MODEL = "deepseek/deepseek-chat-v3.1:free";

export const RECIPE_TIMEOUT_MS = 50_000;
export const RECIPE_MAX_TOKENS = 6144;
export const RECIPE_TEMPERATURE = 0.7;

export const RECIPE_TARGET_COUNT = 3;
export const RECIPE_MAX_INGREDIENTS = 60;
export const RECIPE_MAX_EXCLUDE_TITLES = 20;

export const RECIPE_CACHE_TTL_MS = 5 * 60 * 1000;
export const RECIPE_CACHE_MAX_ENTRIES = 100;

export const RECIPE_IP_RATE_LIMIT_MAX = 10;
export const RECIPE_IP_RATE_LIMIT_WINDOW_MS = 60_000;

export const RECIPE_REQUEST_BODY_MAX_BYTES = 100 * 1024; // 100KB
export const RECIPE_MIN_INTERVAL_MS = 3_000; // 연타 방지 최소 간격

export const RECIPE_CHECKLIST_STORAGE_KEY = "fridgechef_recipe_checklist";

export const DEFAULT_RECIPE_PREFERENCES: RecipePreferences = {
  maxTimeMinutes: null,
  difficulty: "any",
  cuisine: "any",
  servings: 2,
  excludedIngredients: [],
  assumePantry: true,
  extraInstructions: [],
};

export const COOK_TIME_OPTIONS: { value: CookTimeOption; label: string }[] = [
  { value: 15, label: "15분" },
  { value: 30, label: "30분" },
  { value: 60, label: "60분" },
  { value: null, label: "제한 없음" },
];

export const DIFFICULTY_OPTIONS: { value: DifficultyOption; label: string }[] = [
  { value: "easy", label: "초보" },
  { value: "medium", label: "중급" },
  { value: "any", label: "상관없음" },
];

export const DIFFICULTY_LABELS: Record<RecipeDifficulty, string> = {
  easy: "초보",
  medium: "중급",
  hard: "고급",
};

export const CUISINE_OPTIONS: { value: CuisineOption; label: string }[] = [
  { value: "korean", label: "한식" },
  { value: "western", label: "양식" },
  { value: "chinese", label: "중식" },
  { value: "japanese", label: "일식" },
  { value: "snack", label: "간식·안주" },
  { value: "any", label: "상관없음" },
];

export const CUISINE_LABELS: Record<RecipeCuisine, string> = {
  korean: "한식",
  western: "양식",
  chinese: "중식",
  japanese: "일식",
  snack: "간식·안주",
  other: "기타",
};

export const COMMON_ALLERGENS = [
  "땅콩",
  "우유",
  "계란",
  "갑각류",
  "새우",
  "밀",
  "대두",
  "견과류",
  "복숭아",
  "돼지고기",
  "고등어",
] as const;

export interface RecipePreset {
  id: "quick15" | "beginner" | "oneBowl" | "diet" | "anju";
  label: string;
  patch?: Partial<Pick<RecipePreferences, "maxTimeMinutes" | "difficulty" | "cuisine">>;
  extraInstruction?: string;
}

export const RECIPE_PRESETS: RecipePreset[] = [
  { id: "quick15", label: "15분 컷", patch: { maxTimeMinutes: 15, difficulty: "easy" } },
  { id: "beginner", label: "초보 요리", patch: { difficulty: "easy", maxTimeMinutes: 30 } },
  {
    id: "oneBowl",
    label: "한 그릇 요리",
    extraInstruction: "한 그릇(덮밥/볶음밥/국수 등) 형태",
  },
  {
    id: "diet",
    label: "다이어트식",
    extraInstruction: "기름·당 최소화, 저칼로리 조리법",
  },
  { id: "anju", label: "술안주", patch: { cuisine: "snack" } },
];

/**
 * Safety Guard용 알레르기/제외 재료 동의어 사전.
 * 1글자 키("밀", "게", "콩")는 일반 단어 오탐 방지를 위해 파생어 목록 또는 재료명 정확 일치로 검사한다.
 */
export const ALLERGY_SYNONYMS: Record<string, string[]> = {
  새우: ["새우", "쉬림프", "대하", "중하", "칵테일새우", "새우젓", "새우살", "shrimp", "prawn"],
  갑각류: [
    "갑각류",
    "새우",
    "쉬림프",
    "대하",
    "꽃게",
    "대게",
    "게살",
    "게맛살",
    "크랩",
    "랍스터",
    "바닷가재",
    "가재",
    "크릴",
    "새우젓",
    "shrimp",
    "crab",
    "lobster",
  ],
  땅콩: ["땅콩", "피넛", "피넛버터", "땅콩버터", "땅콩가루", "peanut"],
  견과류: [
    "견과류",
    "땅콩",
    "호두",
    "아몬드",
    "캐슈넛",
    "피스타치오",
    "마카다미아",
    "헤이즐넛",
    "피칸",
    "브라질너트",
    "피넛",
    "peanut",
    "walnut",
    "almond",
    "cashew",
  ],
  우유: [
    "우유",
    "유제품",
    "치즈",
    "버터",
    "생크림",
    "휘핑크림",
    "요거트",
    "요구르트",
    "연유",
    "분유",
    "크림치즈",
    "모짜렐라",
    "체다",
    "파마산",
    "milk",
    "cream",
    "cheese",
    "butter",
  ],
  계란: ["계란", "달걀", "노른자", "흰자", "메추리알", "마요네즈", "지단", "egg"],
  밀: [
    "밀가루",
    "중력분",
    "박력분",
    "강력분",
    "부침가루",
    "튀김가루",
    "빵가루",
    "식빵",
    "파스타",
    "스파게티",
    "우동",
    "소면",
    "라면",
    "만두피",
    "또띠아",
    "글루텐",
    "통밀",
    "밀면",
    "wheat",
    "flour",
  ],
  대두: [
    "대두",
    "두부",
    "순두부",
    "연두부",
    "두유",
    "콩나물",
    "된장",
    "간장",
    "청국장",
    "콩가루",
    "유부",
    "검은콩",
    "완두콩",
    "soy",
    "tofu",
  ],
  복숭아: ["복숭아", "황도", "백도", "천도복숭아", "peach"],
  고등어: ["고등어", "mackerel"],
  돼지고기: [
    "돼지고기",
    "삼겹살",
    "목살",
    "앞다리살",
    "뒷다리살",
    "항정살",
    "베이컨",
    "스팸",
    "소시지",
    "돈까스",
    "pork",
    "bacon",
    "ham",
  ],
  조개류: ["조개", "바지락", "홍합", "전복", "가리비", "꼬막", "clam", "oyster", "mussel"],
};
