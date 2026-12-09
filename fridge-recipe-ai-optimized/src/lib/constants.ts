import type { IngredientCategory } from "@/types/ingredients";

export const OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions";
export const DEFAULT_VISION_MODEL = "google/gemma-3-27b-it:free";

export const MAX_ORIGINAL_FILE_BYTES = 10 * 1024 * 1024; // 10MB
export const MAX_PAYLOAD_BYTES = 4 * 1024 * 1024; // 4MB (전처리 후 이미지)
export const MAX_CONTENT_LENGTH_BYTES = 5.5 * 1024 * 1024; // Base64 오버헤드 포함 요청 본문
export const IMAGE_MAX_DIMENSION = 1024;
export const IMAGE_JPEG_QUALITY = 0.8;
/** 호출 1회 타임아웃 상한 (실제 값은 남은 요청 예산과 비교해 더 작은 값 사용) */
export const VISION_TIMEOUT_MS = 25_000;
/** 요청 전체 데드라인 — 라우트 maxDuration(60초)보다 짧게 유지 */
export const VISION_DEADLINE_MS = 55_000;
/** 재시도·폴백 호출을 시작하기 위한 최소 남은 시간 */
export const VISION_MIN_CALL_BUDGET_MS = 5_000;

export const CACHE_TTL_MS = 5 * 60 * 1000;
export const CACHE_MAX_ENTRIES = 100;

export const IP_RATE_LIMIT_MAX_REQUESTS = 10;
export const IP_RATE_LIMIT_WINDOW_MS = 60_000;

/** OpenRouter 무료 모델 한도(참고값, 정책 변경 가능) */
export const FREE_TIER_RATE_INFO = { rpm: 20, rpdLow: 50, rpdHigh: 1000 } as const;

export const MAX_INGREDIENTS_COUNT = 40;
export const MAX_INGREDIENT_NAME_LENGTH = 30;
/** 수량 문자열 상한 (스캔 히스토리·레시피 요청 스키마와 동일) */
export const MAX_INGREDIENT_QUANTITY_LENGTH = 40;

export const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export const UNDO_TIMEOUT_MS = 5000;

export const SESSION_STORAGE_KEY = "fridgechef_confirmed_ingredients";

export const CATEGORY_ORDER: IngredientCategory[] = [
  "vegetable",
  "fruit",
  "meat",
  "seafood",
  "dairy_egg",
  "grain_noodle",
  "seasoning",
  "processed",
  "beverage",
  "other",
];

export const CATEGORY_META: Record<
  IngredientCategory,
  { label: string; color: string }
> = {
  vegetable: { label: "채소", color: "#2D6A4F" },
  fruit: { label: "과일", color: "#C2410C" },
  meat: { label: "육류", color: "#9F1239" },
  seafood: { label: "해산물", color: "#0E7490" },
  dairy_egg: { label: "유제품·달걀", color: "#A16207" },
  grain_noodle: { label: "곡류·면", color: "#92400E" },
  seasoning: { label: "양념·소스", color: "#7C2D12" },
  processed: { label: "가공식품", color: "#4338CA" },
  beverage: { label: "음료", color: "#0369A1" },
  other: { label: "기타", color: "#57534E" },
};

/** 한국어 식재료 동의어 표준화 사전 (키: 변형 표기 → 값: 표준 명칭) */
export const SYNONYM_MAP: Record<string, string> = {
  달걀: "계란",
  유정란: "계란",
  계란판: "계란",
  파: "대파",
  흰파: "대파",
  대파뿌리: "대파",
  "돼지고기 삼겹살": "삼겹살",
  "삼겹살 팩": "삼겹살",
  우유팩: "우유",
  "우유 팩": "우유",
  흰우유: "우유",
  양배추잎: "양배추",
  "방울 토마토": "방울토마토",
  "미니 토마토": "방울토마토",
  "대추 방울토마토": "방울토마토",
  "느타리 버섯": "느타리버섯",
  "양송이 버섯": "양송이버섯",
  "팽이 버섯": "팽이버섯",
  "표고 버섯": "표고버섯",
  "청양 고추": "청양고추",
  "풋고추": "고추",
  "닭 가슴살": "닭가슴살",
  "닭고기 가슴살": "닭가슴살",
  "체다 치즈": "체다치즈",
  슬라이스치즈: "체다치즈",
  "슬라이스 치즈": "체다치즈",
  "참치 캔": "참치캔",
  통조림참치: "참치캔",
  "두부 한모": "두부",
  연두부: "연두부",
  시금치잎: "시금치",
  깻잎잎: "깻잎",
  "대파 한단": "대파",
  "양파 망": "양파",
  김치통: "김치",
  배추김치: "김치",
  포기김치: "김치",
  "고추 장": "고추장",
  "감자 알": "감자",
  "당근 뿌리": "당근",
};

/** 수동 추가 자동완성용 자주 쓰는 식재료 사전 */
export const COMMON_KOREAN_INGREDIENTS: { name: string; category: IngredientCategory }[] = [
  { name: "계란", category: "dairy_egg" },
  { name: "대파", category: "vegetable" },
  { name: "쪽파", category: "vegetable" },
  { name: "양파", category: "vegetable" },
  { name: "마늘", category: "vegetable" },
  { name: "생강", category: "vegetable" },
  { name: "김치", category: "processed" },
  { name: "두부", category: "processed" },
  { name: "참기름", category: "seasoning" },
  { name: "들기름", category: "seasoning" },
  { name: "간장", category: "seasoning" },
  { name: "고추장", category: "seasoning" },
  { name: "된장", category: "seasoning" },
  { name: "쌈장", category: "seasoning" },
  { name: "고춧가루", category: "seasoning" },
  { name: "식용유", category: "seasoning" },
  { name: "설탕", category: "seasoning" },
  { name: "소금", category: "seasoning" },
  { name: "후추", category: "seasoning" },
  { name: "돼지고기", category: "meat" },
  { name: "삼겹살", category: "meat" },
  { name: "닭가슴살", category: "meat" },
  { name: "닭다리", category: "meat" },
  { name: "소고기", category: "meat" },
  { name: "다진 소고기", category: "meat" },
  { name: "베이컨", category: "meat" },
  { name: "소시지", category: "processed" },
  { name: "햄", category: "processed" },
  { name: "참치캔", category: "processed" },
  { name: "스팸", category: "processed" },
  { name: "어묵", category: "processed" },
  { name: "고등어", category: "seafood" },
  { name: "오징어", category: "seafood" },
  { name: "새우", category: "seafood" },
  { name: "멸치", category: "seafood" },
  { name: "우유", category: "dairy_egg" },
  { name: "버터", category: "dairy_egg" },
  { name: "치즈", category: "dairy_egg" },
  { name: "체다치즈", category: "dairy_egg" },
  { name: "요거트", category: "dairy_egg" },
  { name: "감자", category: "vegetable" },
  { name: "고구마", category: "vegetable" },
  { name: "당근", category: "vegetable" },
  { name: "애호박", category: "vegetable" },
  { name: "오이", category: "vegetable" },
  { name: "청양고추", category: "vegetable" },
  { name: "콩나물", category: "vegetable" },
  { name: "숙주", category: "vegetable" },
  { name: "버섯", category: "vegetable" },
  { name: "팽이버섯", category: "vegetable" },
  { name: "양송이버섯", category: "vegetable" },
  { name: "배추", category: "vegetable" },
  { name: "양배추", category: "vegetable" },
  { name: "시금치", category: "vegetable" },
  { name: "깻잎", category: "vegetable" },
  { name: "상추", category: "vegetable" },
  { name: "브로콜리", category: "vegetable" },
  { name: "토마토", category: "vegetable" },
  { name: "방울토마토", category: "vegetable" },
  { name: "파프리카", category: "vegetable" },
  { name: "사과", category: "fruit" },
  { name: "바나나", category: "fruit" },
  { name: "레몬", category: "fruit" },
  { name: "딸기", category: "fruit" },
  { name: "식빵", category: "grain_noodle" },
  { name: "라면", category: "grain_noodle" },
  { name: "파스타면", category: "grain_noodle" },
  { name: "소면", category: "grain_noodle" },
  { name: "쌀", category: "grain_noodle" },
  { name: "밥", category: "grain_noodle" },
  { name: "떡", category: "grain_noodle" },
  { name: "만두", category: "processed" },
  { name: "콜라", category: "beverage" },
  { name: "주스", category: "beverage" },
];

export const SAMPLE_FRIDGE_IMAGES = [
  {
    id: "korean",
    title: "한식 집밥 냉장고",
    description: "계란, 대파, 김치, 두부, 삼겹살 등",
    src: "/samples/sample-korean-fridge.jpg",
  },
  {
    id: "simple",
    title: "간단 자취 냉장고",
    description: "계란, 방울토마토, 버섯, 치즈, 닭가슴살 등",
    src: "/samples/sample-simple-fridge.jpg",
  },
] as const;
