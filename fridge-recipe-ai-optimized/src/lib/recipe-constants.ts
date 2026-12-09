import type {
  CookTimeOption,
  CuisineOption,
  DifficultyOption,
  RecipeCuisine,
  RecipeDifficulty,
  RecipePreferences,
} from "@/types/recipes";

export const DEFAULT_RECIPE_MODEL = "deepseek/deepseek-chat-v3.1:free";

/** 호출 1회 타임아웃 상한 (실제 값은 남은 요청 예산과 비교해 더 작은 값 사용) */
export const RECIPE_TIMEOUT_MS = 35_000;
/** 요청 전체 데드라인 — 라우트 maxDuration(60초)보다 짧게 유지 */
export const RECIPE_DEADLINE_MS = 55_000;
/** 재시도·폴백·보충 호출을 시작하기 위한 최소 남은 시간 */
export const RECIPE_MIN_CALL_BUDGET_MS = 8_000;
export const RECIPE_MAX_TOKENS = 6144;
export const RECIPE_TEMPERATURE = 0.7;

export const RECIPE_TARGET_COUNT = 3;
export const RECIPE_MAX_INGREDIENTS = 60;
export const RECIPE_MAX_EXCLUDE_TITLES = 20;

/** 요청 입력 상한 (프롬프트 인젝션·토큰 비용 방지) — 프로필 알레르기 30 + 비선호 30 을 수용 */
export const RECIPE_MAX_EXCLUDED_INGREDIENTS = 60;
export const RECIPE_MAX_EXCLUDED_INGREDIENT_LENGTH = 30;
export const RECIPE_MAX_EXCLUDE_TITLE_LENGTH = 120;
export const RECIPE_MAX_EXTRA_INSTRUCTIONS = 10;
export const RECIPE_MAX_EXTRA_INSTRUCTION_LENGTH = 60;
export const RECIPE_MAX_INGREDIENT_NAME_LENGTH = 40;
export const RECIPE_MAX_INGREDIENT_QUANTITY_LENGTH = 40;
/** 요청 본문 재료 배열 상한 (서버는 이후 60개로 절단) */
export const RECIPE_MAX_REQUEST_INGREDIENTS = 200;

/**
 * 레시피 필드 상한 — 모델 응답 파서(parse-recipes)와 저장 스키마(saved-recipes-repo)가 공유한다.
 * 파서가 이 값으로 잘라내므로 생성된 레시피는 항상 저장 스키마를 통과한다.
 */
export const RECIPE_FIELD_LIMITS = {
  title: 120,
  summary: 400,
  maxIngredients: 60,
  ingredientName: 60,
  amount: 40,
  maxSteps: 30,
  stepInstruction: 500,
  maxTimerMinutes: 1440,
  maxSubstitutions: 20,
  substitutionText: 100,
  maxTips: 10,
  tip: 300,
  maxTotalTimeMinutes: 1440,
  maxServings: 20,
} as const;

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

/** 프로필 식단 유형 → 추가 지시 문구 (profile-preferences 와 서버 화이트리스트가 공유) */
export const DIET_EXTRA_INSTRUCTIONS = {
  vegetarian: "채식 식단(육류·해산물 제외)",
  vegan: "비건 식단(모든 동물성 재료 제외)",
  pescatarian: "페스코 식단(육류 제외, 해산물 허용)",
  low_carb: "저탄수화물 식단 선호",
} as const;

/** 서버가 프롬프트에 넣도록 허용하는 extraInstructions (프롬프트 인젝션 방지 화이트리스트) */
export const ALLOWED_EXTRA_INSTRUCTIONS: ReadonlySet<string> = new Set<string>([
  ...RECIPE_PRESETS.flatMap((p) => (p.extraInstruction ? [p.extraInstruction] : [])),
  ...Object.values(DIET_EXTRA_INSTRUCTIONS),
]);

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
