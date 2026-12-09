# PRD Step 2 — 재료 기반 레시피 생성 (FridgeChef AI)

| 항목 | 내용 |
|---|---|
| 문서 버전 | v1.0 |
| 작성일 | 2026-12-09 |
| 단계 | 2 / 3 (확정 재료 → 레시피 생성) |
| 사용 모델 | `deepseek/deepseek-chat-v3.1:free` (OpenRouter) |
| 선행 문서 | `PRD_step1.md` (이미지 인식) |
| 후행 문서 | `PRD_step3.md` (프로필 · 레시피 저장) |

---

## 1. 문서 개요 및 연계

### 1.1 목표
1단계에서 사용자가 검수·확정한 재료(`ConfirmedIngredient[]`)와 요리 조건을 입력받아, `deepseek/deepseek-chat-v3.1:free` 모델로 **실제로 만들 수 있는 레시피 3종**을 구조화된 JSON으로 생성하고 보기 좋게 보여준다.

### 1.2 단계 간 연계

```mermaid
flowchart LR
    S1["1단계 ConfirmedIngredient 배열"] --> S2["2단계 POST /api/recipes/generate"]
    P["요리 조건 RecipePreferences"] --> S2
    S2 --> R["GeneratedRecipe 배열 (schemaVersion 1)"]
    R --> S3["3단계 saved_recipes.recipe_data (JSONB)"]
```

- **입력 계약**: 1단계의 `ConfirmedIngredient` (`name`, `category`, `quantity`, `source`)
- **출력 계약**: `GeneratedRecipe` — `schemaVersion: 1`을 포함하며 3단계 `saved_recipes.recipe_data`(JSONB)와 메타 컬럼에 1:1로 매핑된다.
- 이 문서의 스키마는 3단계의 저장 포맷이므로, 필드 변경 시 `schemaVersion`을 올리고 마이그레이션 전략을 따른다.

### 1.3 범위

**In-Scope**
- 요리 조건 설정 UI (시간/난이도/종류/인분/제외 재료·알레르기/기본 양념 가정)
- `POST /api/recipes/generate` (서버에서 OpenRouter 호출)
- 레시피 3종 카드 목록 + 상세 화면, "다른 레시피 추천" 재생성
- 알레르기 사후 검증(Safety Guard), 응답 검증(Zod)
- 3단계 저장 버튼의 **자리(placeholder)와 상태/훅 준비** (비로그인 시 비활성 또는 안내)

**Out-of-Scope (2단계)**
- 로그인, 레시피 영구 저장 (3단계)
- 레시피 이미지 생성, 영양소 정밀 계산, 장보기 목록 연동, 스트리밍 응답

### 1.4 성공 지표 (KPI)

| 지표 | 목표 |
|---|---|
| 레시피 생성 응답 시간 (p50 / p95) | 20초 이하 / 50초 이하 |
| JSON 파싱·검증 성공률 (폴백/재시도 포함) | 97% 이상 |
| 레시피 평균 재료 매칭률 (`matchRate`) | 70% 이상 |
| 알레르기/제외 재료 위반 레시피가 사용자에게 노출되는 비율 | 0% (Safety Guard로 차단) |
| 레시피 상세 열람률 | 생성 성공 세션의 70% 이상 |

### 1.5 환경변수

```env
OPENROUTER_API_KEY=sk-or-...                 # 서버 전용
OPENROUTER_RECIPE_MODEL=deepseek/deepseek-chat-v3.1:free
OPENROUTER_RECIPE_FALLBACK_MODEL=            # 선택. 비워두면 폴백 없음
OPENROUTER_SITE_URL=https://your-app.example.com
OPENROUTER_APP_TITLE=FridgeChef AI
```

---

## 2. 사용자 스토리 및 UX 플로우

### 2.1 사용자 스토리

| ID | 스토리 |
|---|---|
| US-2.1 | 사용자로서, 1단계에서 확정한 재료를 그대로 이어받아 레시피를 추천받고 싶다. |
| US-2.2 | 사용자로서, 시간/난이도/음식 종류/인분 같은 조건을 쉽게 고르고 싶다. |
| US-2.3 | 사용자로서, 알레르기나 먹지 않는 재료를 지정하면 절대 포함되지 않길 원한다. |
| US-2.4 | 사용자로서, 3가지 레시피를 카드로 비교하고 가장 끌리는 것을 고르고 싶다. |
| US-2.5 | 사용자로서, 내가 가진 재료와 더 사야 할 재료를 한눈에 구분하고 싶다. |
| US-2.6 | 사용자로서, 마음에 안 들면 이미 본 것과 겹치지 않게 다른 레시피를 받고 싶다. |
| US-2.7 | 사용자로서, 마음에 드는 레시피를 나중에 저장할 수 있다는 것을 알고 싶다. |

### 2.2 UX 플로우

```mermaid
flowchart TD
    A["1단계에서 확정한 재료 도착"] --> B["재료 확인 및 요리 조건 설정"]
    B --> C{"빠른 프리셋 선택?"}
    C -->|"예: 15분 컷, 초보 요리"| D["조건 자동 채움"]
    C -->|"아니오"| E["세부 옵션 직접 설정"]
    D --> F["레시피 추천받기"]
    E --> F
    F --> G["POST /api/recipes/generate"]
    G --> H{"응답 상태"}
    H -->|"성공"| I["레시피 3종 카드 목록"]
    H -->|"RATE_LIMITED / TIMEOUT / 오류"| J["오류 안내 + 재시도"]
    J --> F
    I --> K["카드 선택 → 상세 레시피"]
    K --> L{"사용자 액션"}
    L -->|"저장 (3단계)"| M["로그인 유도 / 저장 훅 호출"]
    L -->|"다른 레시피 추천"| N["excludeTitles 포함 재요청"]
    N --> G
    L -->|"조건 변경"| B
    L -->|"재료 수정"| O["1단계 재료 편집으로 이동"]
```

---

## 3. 기능 요구사항

### FR-2.1 재료 확인 및 요리 조건 설정 UI

**재료 요약 패널**: 1단계 `ConfirmedIngredient[]`를 칩으로 표시, 이 화면에서도 추가/삭제 가능. 재료가 0개이면 생성 버튼 비활성.

**요리 조건 (`RecipePreferences`)**

| 항목 | 옵션 | 기본값 |
|---|---|---|
| 조리 시간 | 15분 / 30분 / 60분 / 제한 없음 | 제한 없음 |
| 난이도 | 초보 / 중급 / 상관없음 | 상관없음 |
| 음식 종류 | 한식 / 양식 / 중식 / 일식 / 간식·안주 / 상관없음 | 상관없음 |
| 인분 | 1 ~ 4인분 | 2인분 |
| 제외 재료 · 알레르기 | 자유 입력 태그 + 흔한 알레르기 빠른 선택(땅콩, 우유, 계란, 갑각류, 밀, 대두 등) | 없음 |
| 기본 양념 보유 가정 | ON/OFF 토글 (소금, 설탕, 간장, 식용유, 후추, 고춧가루 등) | **ON** |
| 빠른 프리셋 | "15분 컷", "초보 요리", "한 그릇 요리", "다이어트식", "술안주" | 선택 안 함 |

**프리셋 매핑 예시**

| 프리셋 | 적용 조건 |
|---|---|
| 15분 컷 | 시간 15분, 난이도 초보 |
| 초보 요리 | 난이도 초보, 시간 30분 이하 |
| 한 그릇 요리 | 프롬프트 지시에 "한 그릇(덮밥/볶음밥/국수 등) 형태" 추가 |
| 다이어트식 | 프롬프트 지시에 "기름·당 최소화, 저칼로리 조리법" 추가 |
| 술안주 | 음식 종류 간식·안주 |

> 3단계 이후 로그인 사용자는 프로필의 알레르기/비선호 재료/기본 인분이 이 폼에 자동 프리필된다 (`PRD_step3.md` FR-3.4). 2단계에서는 폼 초기값을 주입할 수 있는 `initialPreferences` prop을 미리 설계해 둔다.

### FR-2.2 OpenRouter `deepseek/deepseek-chat-v3.1:free` 연동

**엔드포인트**: `POST /api/recipes/generate` (Route Handler, 서버에서만 OpenRouter 호출)

**OpenRouter 요청 헤더**: 1단계와 동일 (`Authorization`, `Content-Type`, `HTTP-Referer`, `X-Title`)

**OpenRouter 요청 본문**

```json
{
  "model": "deepseek/deepseek-chat-v3.1:free",
  "temperature": 0.7,
  "max_tokens": 4096,
  "response_format": { "type": "json_object" },
  "messages": [
    { "role": "system", "content": "<시스템 프롬프트 — FR-2.3>" },
    { "role": "user", "content": "<재료 + 조건 + excludeTitles 를 담은 사용자 프롬프트>" }
  ]
}
```

**설계 결정 및 제약 대응**

| 이슈 | 대응 |
|---|---|
| 모델 컨텍스트 약 164K 토큰 | 재료/조건/제외 목록을 담기에 충분. 입력 재료는 최대 60개로 제한하여 품질 유지. |
| `json_object` 모드는 무료 라우팅 업스트림에 따라 지원 편차 | 우선 `response_format: { type: "json_object" }`로 호출. 파라미터 미지원 오류(400 등) 수신 시 `response_format`을 제거하고 프롬프트 기반 JSON 강제로 **1회 폴백** 호출. |
| 모델이 코드펜스/부연설명 포함 가능 | 코드펜스 제거 → 첫 `{` ~ 마지막 `}` 추출 → `JSON.parse` → Zod 검증 |
| 스키마 검증 실패 | 오류 요약을 덧붙여 **1회 재시도**, 재실패 시 `PARSE_ERROR` |
| 일부 레시피만 유효 | 유효한 레시피만 반환하되 3개 미만이면 부족분 보충 1회 요청(비용 대비 선택). 최소 1개 유효 시 `partial: true` |
| `429` / `503` | 쿨다운 안내. `Retry-After` 존중, 단발 백오프 재시도 1회. `OPENROUTER_RECIPE_FALLBACK_MODEL` 설정 시 폴백 |
| 응답 지연 | 서버 타임아웃 **50초** (`AbortController`) → `TIMEOUT` |
| 모델 변동 | 응답의 실제 사용 모델 ID를 `meta.model`에 담아 반환 |

**Rate Limit 인지 (공통)**: 무료 모델은 분당 약 20회, 일일 약 50회(누적 구매 \$10 미만) ~ 1,000회(\$10 이상) 수준의 제한이 있다. 1회 생성 = 1 요청(실패 재시도 포함 최대 3 요청)이므로, "다른 레시피 추천" 연타를 막기 위해 요청 중 버튼 비활성화 + 최소 3초 간격을 둔다. 수치는 상수로 분리한다.

### FR-2.3 레시피 생성 프롬프트 설계

**원칙**
1. **보유 재료 활용 극대화**: 보유 재료만으로 가능한 레시피 우선, 부족 재료는 최소화(핵심 부재료 최대 3개).
2. **3개 메뉴 다양성**: 주재료/조리법/음식 종류가 겹치지 않게 (예: 볶음 / 찌개·국 / 구이·무침).
3. **한국어 계량 표준화**: 숟가락(큰술/작은술), 컵, 개, g 등 일반 가정 단위. 예) "간장 2큰술", "계란 2개".
4. **알레르기·제외 재료 절대 배제** (대체재료 제안에서도 포함 금지).
5. **재추천 중복 방지**: `excludeTitles`에 있는 제목과 동일/유사 메뉴 금지.
6. **억지 조합 금지**: 어울리지 않는 재료는 사용하지 않아도 된다. 보유 재료를 전부 쓸 필요 없음.
7. 기본 양념 가정이 ON이면 소금/설탕/간장/식용유/후추/고춧가루/다진 마늘/참기름 등은 `pantry`로 분류하되 보유로 간주.
8. 칼로리는 **AI 추정치**로 `estimatedCaloriesPerServing`에 정수 또는 `null`.

**시스템 프롬프트 예시**

```text
당신은 한국 가정식에 능숙한 요리 전문가이자 레시피 개발자입니다.
사용자가 가진 재료와 조건을 바탕으로 실제로 만들 수 있는 레시피 3개를 추천하세요.

반드시 지켜야 할 규칙:
1. 출력은 아래 JSON 스키마를 따르는 "JSON 객체 하나만" 출력합니다. 설명, 마크다운, 코드펜스 금지.
2. 레시피는 정확히 3개이며, 주재료·조리법·음식 종류가 서로 달라야 합니다.
3. 사용자의 보유 재료를 최대한 활용하고, 추가로 필요한 재료(missing)는 레시피당 최대 3개로 제한합니다.
4. 제외 재료와 알레르기 재료는 어떤 형태로도(대체재료 포함) 포함하지 않습니다.
5. 기본 양념 보유 가정이 true이면 소금, 설탕, 간장, 식용유, 후추, 고춧가루, 다진 마늘, 참기름 등은 pantry로 분류합니다.
6. 계량은 큰술/작은술/컵/개/g 등 한국 가정 단위로 구체적으로 작성합니다.
7. excludeTitles에 있는 메뉴와 같거나 매우 비슷한 메뉴는 추천하지 않습니다.
8. 조리 순서는 번호가 있는 구체적 단계로 작성하고, 각 단계는 한두 문장으로 간결하게 씁니다.
9. 조리 시간, 난이도, 인분 조건을 반드시 지킵니다.
10. 칼로리는 추정치이며 알 수 없으면 null로 둡니다.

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
}
```

**사용자 프롬프트 예시**

```text
보유 재료: 계란 6개, 대파 1단, 김치 1통, 두부, 참치캔 1개, 양파 2개
조건:
- 최대 조리 시간: 30분
- 난이도: 초보
- 음식 종류: 한식
- 인분: 2
- 제외 재료/알레르기: 땅콩, 새우
- 기본 양념 보유 가정: true
- 추가 지시: 한 그릇 요리 형태 선호
이미 추천한 메뉴(중복 금지): 김치찌개, 계란말이
위 조건에 맞는 레시피 3개를 JSON으로만 출력하세요.
```

### FR-2.4 레시피 목록 · 상세 UI

**목록 (카드 3종)**
- 제목, 한 줄 요약, 조리 시간, 난이도, 인분, 추정 칼로리 배지
- **재료 매칭률 `matchRate`**: `owned / (owned + missing)` × 100 (서버에서 계산하여 응답에 포함, `pantry`는 분모/분자 모두에서 제외)
- 부족 재료 개수 배지 ("추가 필요 2개")
- 카드 하단: "자세히 보기", 저장 버튼 자리

**상세 (모달 또는 `/recipes/[tempId]`)**
1. 헤더: 제목, 요약, 시간/난이도/인분/칼로리(AI 추정) 배지
2. **재료 체크리스트**: 3개 그룹 — 보유(`owned`, 체크 상태), 기본 양념(`pantry`), 추가 필요(`missing`, 강조색). 인분 변경 시 수량 비례 표시는 확장 과제(2단계는 모델 생성 인분 고정, 조건 변경 후 재생성).
3. **조리 순서**: 번호 단계, `timerMinutes`가 있으면 타이머 아이콘 표시
4. **대체 재료**: `substitutions` 목록
5. **셰프 팁**: `tips`
6. **고지 문구**: "칼로리와 영양 정보는 AI 추정치이며 정확하지 않을 수 있습니다. 알레르기가 있는 경우 재료 성분을 반드시 직접 확인하세요."
7. **하단 액션**: "저장하기"(3단계 훅 — 2단계에서는 로그인 필요 안내 또는 비활성), "다른 레시피 추천", "조건 변경"

**3단계 연동 훅 준비**: `useSaveRecipe()` 인터페이스(`save(recipe, context)`)를 정의하고 2단계에서는 no-op/로그인 안내로 구현. `context`에는 생성 당시 재료·조건 스냅샷(`sourceIngredients`, `preferences`)을 포함한다.

---

## 4. 데이터 모델 및 API 명세

### 4.1 TypeScript 타입

```ts
import type { ConfirmedIngredient } from "./step1-types";

export type CookTimeOption = 15 | 30 | 60 | null;        // null = 제한 없음
export type DifficultyOption = "easy" | "medium" | "any";
export type CuisineOption = "korean" | "western" | "chinese" | "japanese" | "snack" | "any";

export interface RecipePreferences {
  maxTimeMinutes: CookTimeOption;
  difficulty: DifficultyOption;
  cuisine: CuisineOption;
  servings: 1 | 2 | 3 | 4;
  excludedIngredients: string[];       // 알레르기 + 기피 재료
  assumePantry: boolean;               // 기본 양념 보유 가정
  extraInstructions?: string[];        // 프리셋에서 파생된 추가 지시
}

export interface RecipeIngredientItem {
  name: string;
  amount: string;                      // "2큰술", "1개" 등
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
  tempId: string;                      // 서버 생성 UUID (저장 전 임시 식별자)
  title: string;
  summary: string;
  cuisine: "korean" | "western" | "chinese" | "japanese" | "snack" | "other";
  difficulty: "easy" | "medium" | "hard";
  totalTimeMinutes: number;
  servings: number;
  estimatedCaloriesPerServing: number | null;
  ingredients: RecipeIngredientItem[];
  steps: RecipeStep[];
  substitutions: { ingredient: string; alternative: string }[];
  tips: string[];
  matchRate: number;                   // 0~100, 서버 계산
  missingCount: number;                // 서버 계산
}

export interface GenerateRecipesResponse {
  recipes: GeneratedRecipe[];
  partial: boolean;                    // 3개 미만일 때 true
  meta: {
    model: string;                     // 실제 사용 모델
    latencyMs: number;
    retried: boolean;
    jsonModeFallback: boolean;         // response_format 제거 폴백 여부
    cached: boolean;
    generatedAt: string;               // ISO 8601
  };
}
```

### 4.2 `POST /api/recipes/generate`

**Request**

```json
{
  "ingredients": [
    { "name": "계란", "category": "dairy_egg", "quantity": "6개", "source": "ai" },
    { "name": "김치", "category": "processed", "quantity": "1통", "source": "ai" },
    { "name": "참치캔", "category": "processed", "quantity": "1개", "source": "manual" }
  ],
  "preferences": {
    "maxTimeMinutes": 30,
    "difficulty": "easy",
    "cuisine": "korean",
    "servings": 2,
    "excludedIngredients": ["땅콩", "새우"],
    "assumePantry": true,
    "extraInstructions": ["한 그릇 요리 형태 선호"]
  },
  "excludeTitles": ["김치찌개"]
}
```

**Response 200 (요약)**

```json
{
  "recipes": [
    {
      "schemaVersion": 1,
      "tempId": "0d6f4a2e-....",
      "title": "참치김치덮밥",
      "summary": "김치와 참치를 볶아 계란 프라이를 올린 15분 덮밥",
      "cuisine": "korean",
      "difficulty": "easy",
      "totalTimeMinutes": 15,
      "servings": 2,
      "estimatedCaloriesPerServing": 520,
      "ingredients": [
        { "name": "김치", "amount": "1컵", "type": "owned" },
        { "name": "참치캔", "amount": "1개", "type": "owned" },
        { "name": "계란", "amount": "2개", "type": "owned" },
        { "name": "간장", "amount": "1큰술", "type": "pantry" },
        { "name": "깨소금", "amount": "약간", "type": "missing" }
      ],
      "steps": [
        { "order": 1, "instruction": "팬에 식용유를 두르고 김치를 중불에서 2분 볶는다.", "timerMinutes": 2 },
        { "order": 2, "instruction": "기름 뺀 참치와 간장을 넣고 1분 더 볶는다.", "timerMinutes": 1 }
      ],
      "substitutions": [{ "ingredient": "참치캔", "alternative": "스팸 또는 두부" }],
      "tips": ["김치가 많이 신 경우 설탕 반 작은술을 넣어주세요."],
      "matchRate": 75,
      "missingCount": 1
    }
  ],
  "partial": false,
  "meta": {
    "model": "deepseek/deepseek-chat-v3.1:free",
    "latencyMs": 17240,
    "retried": false,
    "jsonModeFallback": false,
    "cached": false,
    "generatedAt": "2026-12-09T20:30:00+09:00"
  }
}
```

### 4.3 서버 후처리 파이프라인
1. 요청 Zod 검증 (재료 1~60개, 이름 정규화, `excludeTitles` 최대 20개)
2. 프롬프트 구성 → OpenRouter 호출 (FR-2.2 폴백/재시도 정책)
3. 응답 JSON 추출 및 Zod 검증, 알 수 없는 enum 값 보정(`cuisine` → `other` 등)
4. **Safety Guard**: 제외/알레르기 키워드(동의어 사전 포함, 예: 새우 ↔ 쉬림프/대하, 땅콩 ↔ 피넛)가 `title`, `ingredients`, `steps`, `substitutions`에 나타나면 해당 레시피 폐기
5. `matchRate`, `missingCount` 계산, `tempId` 부여, `schemaVersion: 1` 설정
6. 유효 레시피가 부족하면 보충 1회 호출, 그래도 부족하면 `partial: true`
7. 위반으로 전부 폐기되고 재시도도 실패 시 `ALLERGY_VIOLATION_RETRY_FAILED`

### 4.4 에러 코드표

| 코드 | HTTP | 의미 | 사용자 메시지 방향 |
|---|---|---|---|
| `EMPTY_INGREDIENTS` | 400 | 재료 0개 | 재료를 1개 이상 입력해주세요 |
| `ALLERGY_VIOLATION_RETRY_FAILED` | 422 | 제외 재료가 포함된 결과만 반복 생성 | 조건을 완화하거나 재료를 조정해주세요 |
| `RATE_LIMITED` | 429 | 무료 모델 한도 초과 | 잠시 후 재시도, 쿨다운 표시 |
| `TIMEOUT` | 504 | 50초 내 응답 없음 | 다시 시도해주세요 |
| `UPSTREAM_MODEL_ERROR` | 502 | OpenRouter/모델 오류 | 일시적 오류 |
| `PARSE_ERROR` | 502 | 재시도 후에도 JSON/스키마 검증 실패 | 다시 추천받기 |

---

## 5. 비기능 요구사항 · 식품 안전 · 엣지 케이스

### 5.1 식품 안전 및 고지
- 알레르기 재료 포함 여부는 **프롬프트 지시 + 서버 Safety Guard 이중 방어**로 처리한다.
- UI에 AI 생성 콘텐츠 면책 고지(칼로리/영양/알레르기)를 상시 노출한다. 알레르기 정보는 의료 조언이 아님을 명시한다.
- 가열이 필요한 식재료(육류, 계란 등)의 조리 단계에는 충분히 익히라는 문구가 포함되도록 프롬프트에서 유도한다.

### 5.2 성능 및 안정성
- 서버 타임아웃 50초, 클라이언트는 단계형 진행 표시("재료 분석 → 레시피 구상 → 결과 정리")와 취소 버튼 제공.
- 동일 (재료+조건+excludeTitles) 해시 입력은 5분 캐시. "다른 레시피 추천"은 `excludeTitles`가 달라지므로 캐시 우회.
- 요청 중 중복 클릭 차단, 최소 3초 간격.
- API 키 서버 격리, IP 기준 분당 요청 제한, 요청 본문 크기 제한.

### 5.3 엣지 케이스

| 상황 | 처리 |
|---|---|
| 재료가 1~2개뿐 | 생성 가능하되 `missing` 비중이 커질 수 있음 안내. "재료를 더 추가하면 추천이 좋아져요" 배너 |
| 서로 어울리지 않는 재료 조합 | 억지 혼합 금지, 일부 재료만 활용하는 레시피 허용. 미사용 재료 안내는 하지 않음 |
| 모든 주재료가 제외 조건과 충돌 | `ALLERGY_VIOLATION_RETRY_FAILED` 또는 "조건에 맞는 레시피가 없어요" 안내 + 조건 완화 제안 |
| 모델이 3개 미만 반환 | 보충 1회 호출, 그래도 부족하면 `partial: true`로 있는 만큼 표시 |
| 모델이 인분/시간 조건 무시 | 서버에서 `totalTimeMinutes > maxTimeMinutes` 레시피는 경고 배지 또는 필터링(설정값) |
| 재료명이 영문/오타 | 서버에서 공백/대소문자 정규화 후 그대로 전달(모델이 해석) |
| 재료 60개 초과 | 상위 60개(수동 추가 우선)로 절단하고 안내 |

---

## 6. 화면 구성 (UI 명세)

| 영역 | 구성 |
|---|---|
| 상단 헤더 | 단계 표시(1 인식 ✓ → **2 레시피** → 3 저장) |
| 재료 요약 패널 | 재료 칩(삭제/추가), "재료 다시 인식" 링크 |
| 조건 필터 바 | 시간/난이도/종류 세그먼트 컨트롤, 인분 스테퍼, 제외 재료 태그 입력, 기본 양념 토글, 프리셋 칩 |
| 주 CTA | "레시피 추천받기" (생성 중 로딩/취소) |
| 로딩 상태 | 3개 카드 스켈레톤 + 단계 메시지 |
| 레시피 카드 그리드 | 데스크톱 3열 / 태블릿 2열 / 모바일 1열. 매칭률 게이지, 배지, 저장 버튼 자리 |
| 상세 | 모달(모바일은 전체 화면 시트): 재료 체크리스트 3그룹, 조리 단계, 대체 재료, 팁, 고지 문구 |
| 하단 액션 | 다른 레시피 추천, 조건 변경, 재료 수정 |
| 빈/오류 상태 | 오류 코드별 안내, 조건 완화 제안, 재시도 버튼 |
| 접근성 | 체크리스트 키보드 조작, 매칭률은 숫자와 게이지 병기, 색상만으로 구분하지 않기 |

---

## 7. 수용 기준 및 테스트 시나리오

### 7.1 수용 기준 체크리스트
- [ ] 1단계의 `ConfirmedIngredient[]`가 손실 없이 2단계 폼에 표시된다.
- [ ] 시간/난이도/종류/인분/제외 재료/기본 양념 조건을 설정할 수 있고 프리셋이 조건으로 매핑된다.
- [ ] 서버가 `deepseek/deepseek-chat-v3.1:free`로 호출하며 `json_object` 미지원 시 `response_format` 없이 1회 폴백한다.
- [ ] 응답이 Zod 검증을 통과한 `GeneratedRecipe`(`schemaVersion: 1`)로만 클라이언트에 전달된다.
- [ ] 제외/알레르기 재료가 포함된 레시피는 사용자에게 절대 노출되지 않는다.
- [ ] 레시피 3종 카드와 상세(재료 3그룹, 단계, 대체재료, 팁, 면책 고지)가 표시된다.
- [ ] `matchRate`가 `pantry`를 제외한 `owned / (owned + missing)`로 계산된다.
- [ ] "다른 레시피 추천" 시 이전 제목이 `excludeTitles`로 전달되어 중복이 줄어든다.
- [ ] 저장 버튼 자리와 `useSaveRecipe()` 훅 인터페이스가 3단계 연동을 위해 준비되어 있다.
- [ ] 429/타임아웃/파싱 오류에서 재시도 UX가 제공되고 중복 요청이 차단된다.

### 7.2 테스트 시나리오

| ID | 시나리오 | 기대 결과 |
|---|---|---|
| T2-01 | 재료 6개 + 기본 조건으로 생성 | 3개 레시피, 모두 스키마 유효, 매칭률 표시 |
| T2-02 | 제외 재료 "새우" 지정, 모델이 새우 포함 레시피를 반환하도록 모킹 | 해당 레시피 폐기, 보충 호출 또는 `partial` |
| T2-03 | 모델이 `json_object` 파라미터를 거부(400)하도록 모킹 | `response_format` 제거 후 재호출, `jsonModeFallback: true` |
| T2-04 | 코드펜스로 감싼 JSON 응답 모킹 | 정상 파싱 |
| T2-05 | 스키마 위반 응답 → 재시도 시 정상 | `retried: true` |
| T2-06 | 두 번 모두 위반 | `PARSE_ERROR` + 재시도 버튼 |
| T2-07 | 재료 0개로 생성 시도 | 버튼 비활성, 서버 직접 호출 시 `EMPTY_INGREDIENTS` |
| T2-08 | 재료 1개(계란)만 | 생성 성공, 재료 추가 권유 배너 |
| T2-09 | "다른 레시피 추천" 클릭 | 요청에 `excludeTitles` 포함, 이전 메뉴와 다른 결과 |
| T2-10 | 15분 + 초보 프리셋 | 요청 `maxTimeMinutes: 15`, `difficulty: easy` |
| T2-11 | 50초 초과 응답 모킹 | `TIMEOUT` 안내 |
| T2-12 | 429 응답 모킹 | `RATE_LIMITED`, 쿨다운 표시, 연타 차단 |
| T2-13 | 상세에서 체크리스트 토글 | 체크 상태 유지(세션 내) |
| T2-14 | 저장 버튼 클릭(비로그인) | 3단계 로그인 유도 안내 또는 비활성 상태 표시 |
