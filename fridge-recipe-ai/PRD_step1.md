# PRD Step 1 — 냉장고 사진 재료 인식 (FridgeChef AI)

| 항목 | 내용 |
|---|---|
| 문서 버전 | v1.0 |
| 작성일 | 2026-12-09 |
| 단계 | 1 / 3 (이미지 입력 → 재료 인식) |
| 사용 모델 | `google/gemma-3-27b-it:free` (OpenRouter) |
| 다음 문서 | `PRD_step2.md` (레시피 생성), `PRD_step3.md` (프로필 · 레시피 저장) |

---

## 1. 문서 개요 및 목표

### 1.1 프로젝트 비전
냉장고 사진 한 장으로 보유 식재료를 자동 인식하고, 그 재료로 만들 수 있는 레시피를 추천하며, 마음에 드는 레시피를 내 프로필에 저장하는 웹 애플리케이션 **FridgeChef AI**를 만든다. "냉장고에 뭐 있지? 오늘 뭐 해먹지?"라는 일상적 고민을 사진 촬영 한 번으로 해결하는 것이 목표다.

### 1.2 3단계 로드맵

| 단계 | 핵심 기능 | AI 모델 | 산출물 |
|---|---|---|---|
| **1단계 (본 문서)** | 이미지 입력, 식재료 인식, 사용자 검수/편집 | `google/gemma-3-27b-it:free` | `ConfirmedIngredient[]` |
| 2단계 | 확정 재료 + 조건 기반 레시피 3종 생성 | `deepseek/deepseek-chat-v3.1:free` | `GeneratedRecipe[]` |
| 3단계 | 회원 프로필, 레시피 영구 저장/관리 | (AI 없음, DB/Auth) | `profiles`, `saved_recipes` |

### 1.3 1단계 범위

**In-Scope**
- 이미지 입력(카메라 촬영, 파일 업로드, 드래그앤드롭, 클립보드 붙여넣기, 샘플 이미지)
- 클라이언트 측 이미지 검증/리사이징/Base64 변환
- 서버(Next.js API Route)에서 OpenRouter `google/gemma-3-27b-it:free` 호출
- 인식 결과(JSON) 파싱/검증 및 사용자 검수·편집 UI
- 2단계로 넘길 `ConfirmedIngredient[]` 확정

**Out-of-Scope (1단계)**
- 레시피 생성 (2단계), 로그인/저장 (3단계)
- 원본 이미지의 서버/DB 영구 저장
- 영수증 OCR, 바코드 인식, 유통기한 자동 인식
- 다중 사진 누적 병합 (확장 과제로만 고려)

### 1.4 성공 지표 (KPI)

| 지표 | 목표 |
|---|---|
| 인식 API 응답 시간 (p50 / p95) | 10초 이하 / 30초 이하 |
| 모델 응답 JSON 파싱 성공률 (재시도 포함) | 97% 이상 |
| 인식 성공 세션 중 사용자가 결과를 확정하여 2단계로 진행한 비율 | 60% 이상 |
| 사용자가 수정(추가/삭제/변경)한 재료의 비율 | 모니터링 (모델 품질 지표) |

### 1.5 권장 기술 스택

| 영역 | 선택 |
|---|---|
| Frontend + BFF | Next.js (App Router, TypeScript), Tailwind CSS, Lucide Icons, Zod |
| AI Gateway | OpenRouter `https://openrouter.ai/api/v1/chat/completions` (서버사이드에서만 호출) |
| 3단계 인증/DB | Supabase (PostgreSQL + Auth + RLS). 대안: Auth.js + Prisma + PostgreSQL |

**환경변수**

```env
OPENROUTER_API_KEY=sk-or-...            # 서버 전용. NEXT_PUBLIC_ 접두사 금지
OPENROUTER_VISION_MODEL=google/gemma-3-27b-it:free
OPENROUTER_VISION_FALLBACK_MODEL=       # 선택. 비워두면 폴백 없음
OPENROUTER_SITE_URL=https://your-app.example.com   # HTTP-Referer 용
OPENROUTER_APP_TITLE=FridgeChef AI                 # X-Title 용
```

> [!NOTE]
> `:free` 모델의 식별자와 업스트림 가용성은 OpenRouter 카탈로그 변동에 따라 바뀔 수 있다. 모델 ID는 코드에 하드코딩하지 않고 환경변수로 주입하되, 기본값은 요구사항에 지정된 `google/gemma-3-27b-it:free`로 고정한다.

---

## 2. 사용자 스토리 및 UX 플로우

### 2.1 사용자 스토리

| ID | 스토리 |
|---|---|
| US-1.1 | 사용자로서, 휴대폰으로 냉장고를 바로 촬영해 업로드하고 싶다. |
| US-1.2 | 사용자로서, 이미 가진 사진을 파일 선택/드래그앤드롭/붙여넣기로 올리고 싶다. |
| US-1.3 | 사용자로서, 가입이나 사진 없이도 샘플 이미지로 서비스를 체험해 보고 싶다. |
| US-1.4 | 사용자로서, AI가 인식한 재료 목록을 확인하고 틀린 것은 고치고 빠진 것은 추가하고 싶다. |
| US-1.5 | 사용자로서, 확신도가 낮은 재료를 한눈에 구분하고 싶다. |
| US-1.6 | 사용자로서, 결과가 마음에 안 들면 같은 사진으로 재분석하거나 다른 사진을 올리고 싶다. |
| US-1.7 | 사용자로서, 내 냉장고 사진이 서버에 저장되지 않는다는 점을 알고 싶다. |

### 2.2 UX 플로우

```mermaid
flowchart TD
    A["랜딩 / 업로드 화면"] --> B{"입력 방식 선택"}
    B -->|"카메라 촬영"| C["이미지 선택됨"]
    B -->|"파일 업로드 / 드래그앤드롭"| C
    B -->|"클립보드 붙여넣기"| C
    B -->|"샘플 이미지 체험"| C
    C --> D{"형식 / 용량 검증"}
    D -->|"실패"| E["오류 안내 후 재선택"]
    E --> B
    D -->|"통과"| F["클라이언트 리사이징 및 Base64 변환"]
    F --> G["미리보기 + 분석하기 버튼"]
    G --> H["POST /api/ingredients/recognize"]
    H --> I{"응답 상태"}
    I -->|"성공"| J["인식 결과 검수 · 편집 화면"]
    I -->|"NOT_FOOD_IMAGE"| K["음식 사진이 아님 안내"]
    I -->|"RATE_LIMITED / 오류"| L["재시도 안내 + 쿨다운 표시"]
    K --> B
    L --> G
    J --> M{"사용자 액션"}
    M -->|"재료 추가 / 수정 / 삭제"| J
    M -->|"재분석"| H
    M -->|"다른 사진 업로드"| B
    M -->|"이 재료로 레시피 추천받기"| N["ConfirmedIngredient 배열 확정 → 2단계"]
```

---

## 3. 기능 요구사항

### FR-1.1 이미지 입력 · 검증 · 클라이언트 전처리

**입력 방식**
1. 모바일 카메라 촬영: `<input type="file" accept="image/*" capture="environment">`
2. 파일 선택 및 드래그앤드롭 영역
3. 클립보드 붙여넣기 (`paste` 이벤트의 이미지 항목)
4. 샘플 이미지 체험 버튼 (저장소 번들 이미지 2~3장)

**검증 규칙**

| 항목 | 규칙 | 실패 시 |
|---|---|---|
| 형식 | `image/jpeg`, `image/png`, `image/webp` | `INVALID_FILE_TYPE` 안내 |
| 원본 용량 | 최대 10MB | `FILE_TOO_LARGE` 안내 |
| 개수 | 1회 1장 (1단계) | 추가 선택 시 교체 확인 |

**전처리 (브라우저 Canvas)**
- 긴 변 기준 최대 **1024px**로 비율 유지 리사이징 (Gemma 3는 내부적으로 약 896×896 수준으로 정규화하므로 그 이상은 토큰/전송량 낭비)
- **JPEG 품질 0.8**로 재인코딩, EXIF 방향(orientation) 보정 후 그리기
- 결과를 `data:image/jpeg;base64,...` Data URL로 변환하여 API 요청 본문에 포함
- 전처리 후 페이로드 목표: 약 1.5MB 이하

### FR-1.2 OpenRouter `google/gemma-3-27b-it:free` 연동

**엔드포인트**: `POST /api/ingredients/recognize` (Next.js Route Handler, 서버에서만 OpenRouter 호출)

**OpenRouter 요청 헤더**

```
Authorization: Bearer <OPENROUTER_API_KEY>
Content-Type: application/json
HTTP-Referer: <OPENROUTER_SITE_URL>
X-Title: <OPENROUTER_APP_TITLE>
```

**OpenRouter 요청 본문 (핵심)**

```json
{
  "model": "google/gemma-3-27b-it:free",
  "temperature": 0.2,
  "max_tokens": 2048,
  "messages": [
    {
      "role": "user",
      "content": [
        { "type": "text", "text": "<통합 지시 프롬프트 — FR-1.3 참고>" },
        { "type": "image_url", "image_url": { "url": "data:image/jpeg;base64,/9j/4AAQ..." } }
      ]
    }
  ]
}
```

**설계 결정 및 제약 대응**

| 이슈 | 대응 |
|---|---|
| 일부 업스트림에서 `role: "system"` 사용 시 `Developer instruction is not enabled` 류 오류 발생 가능 | **system 메시지를 쓰지 않고**, 모든 지시를 `role: "user"` 메시지의 텍스트 파트에 통합한다. |
| `response_format: json_object` / 툴 호출이 `:free` Gemma 3에서 지원되지 않을 수 있음 | `response_format`을 보내지 않는다. 프롬프트로 JSON 출력을 강제하고 서버에서 방어적 파싱한다. |
| 모델이 코드펜스(```` ```json ````)나 설명 문장을 덧붙일 수 있음 | 코드펜스 제거 → 첫 `{`부터 마지막 `}`까지 추출 → `JSON.parse` → Zod 검증 |
| 파싱/검증 실패 | **1회 자동 재시도** (프롬프트 끝에 "이전 응답이 유효한 JSON이 아니었다. JSON만 출력하라" 보강). 재실패 시 `PARSE_ERROR` |
| `429` / `503` / 업스트림 오류 | 사용자에게 재시도 안내. 서버는 `Retry-After` 존중, 단발 재시도 1회(지수 백오프 1~2초). `OPENROUTER_VISION_FALLBACK_MODEL`이 설정되어 있으면 그 모델로 1회 폴백 |
| 모델 응답 지연 | 서버 타임아웃 30초 (`AbortController`) → `UPSTREAM_MODEL_ERROR`(timeout) |

**Rate Limit 인지 (OpenRouter 무료 모델)**
- 일반적으로 분당 약 20회(RPM)
- 일일 한도: 누적 크레딧 구매 \$10 미만 계정은 약 50회/일, \$10 이상은 약 1,000회/일
- 대응: 클라이언트에서 분석 중 버튼 비활성화(중복 요청 방지), 동일 이미지 해시 단기(5분) 결과 캐시, `429` 수신 시 쿨다운 카운트다운 UI 표시
- 한도 수치는 OpenRouter 정책 변경에 따라 달라질 수 있으므로 설정값(상수)으로 분리한다.

### FR-1.3 Vision 프롬프트 설계

**원칙**
1. 한국어 식재료명 표준화 (예: "계란/달걀" → `계란`, "대파/파" → `대파`)
2. 카테고리 분류 (아래 `IngredientCategory`)
3. 수량/상태는 **보이는 범위 내 대략 추정**하고, 불확실하면 `null`
4. `confidence` 3단계 (`high` / `medium` / `low`)
5. `isFoodImage`로 식품/냉장고와 무관한 사진을 판별
6. 추측 억제: 포장지 때문에 내용물이 확인되지 않거나 가려진 항목은 `low`로 표기하거나 제외한다. 보이지 않는 재료를 상상해 추가하지 않는다.
7. 가공식품(소스, 음료 등)은 최종 레시피에 영향이 큰 **식재료 위주**로 추출하고, 조미료/소스는 `seasoning` 카테고리로 분리한다.

**예시 프롬프트 (user 텍스트 파트)**

```text
당신은 냉장고/식재료 사진을 분석하는 식재료 인식 전문가입니다.
첨부된 이미지에서 보이는 식재료를 찾아 아래 JSON 스키마에 맞게 "JSON만" 출력하세요.
설명 문장, 마크다운, 코드펜스는 절대 출력하지 마세요.

규칙:
1. 이미지가 음식/식재료/냉장고와 관련 없으면 isFoodImage를 false로, ingredients를 빈 배열로 반환하세요.
2. 식재료 이름(name)은 한국어 표준 명칭 하나로 통일하세요. (예: 달걀 → 계란)
3. category는 다음 중 하나: vegetable, fruit, meat, seafood, dairy_egg, grain_noodle, seasoning, processed, beverage, other
4. quantity는 눈에 보이는 대략의 수량 문자열(예: "3개", "1팩", "절반")이며, 알 수 없으면 null입니다.
5. confidence는 high(명확히 식별), medium(대체로 확실), low(불확실) 중 하나입니다.
6. 보이지 않거나 가려져서 확인할 수 없는 재료는 추측하여 추가하지 마세요.
7. 같은 재료는 하나로 합치세요.
8. 최대 40개까지만 출력하세요.

출력 JSON 스키마:
{
  "isFoodImage": boolean,
  "ingredients": [
    { "name": string, "category": string, "quantity": string | null, "confidence": "high" | "medium" | "low" }
  ],
  "notes": string | null   // 사진이 어둡거나 일부만 보이는 등 참고사항(한 문장), 없으면 null
}
```

### FR-1.4 인식 결과 검수 · 편집 UI (Human-in-the-Loop)

AI 인식은 오류 가능성이 있으므로 **사용자가 반드시 검수 후 확정**하는 단계를 둔다.

| 기능 | 상세 |
|---|---|
| 카드/칩 리스트 | 재료명, 카테고리 아이콘, 수량, 신뢰도 표시 |
| 신뢰도 강조 | `low`는 경고 색상 테두리 + "확인 필요" 라벨, 기본 정렬 시 상단 배치 |
| 인라인 수정 | 이름/수량/카테고리 클릭 편집 |
| 삭제 | 개별 삭제, 실행 취소(Undo) 토스트 5초 |
| 수동 추가 | 입력창 + Enter, 자동완성(자주 쓰는 재료 사전) |
| 재분석 | 같은 이미지로 다시 호출 (쿨다운 반영, 결과 교체 전 확인) |
| 사진 교체 | 새 사진 업로드 시 편집 내용 폐기 여부 확인 |
| 확정 CTA | "이 재료로 레시피 추천받기" → `ConfirmedIngredient[]`를 상태(Context/Zustand)에 보관 후 2단계 화면 이동 |
| 확장 고려 | 다중 사진 누적 병합(이름 기준 중복 제거) — 1단계에서는 데이터 모델만 이를 방해하지 않도록 설계 |

**검증**: 확정 시 재료가 최소 1개 이상이어야 한다. 이름은 공백 제거 후 1~30자, 중복 이름은 자동 병합.

---

## 4. 데이터 모델 및 API 명세

### 4.1 TypeScript 타입

```ts
export type IngredientCategory =
  | "vegetable" | "fruit" | "meat" | "seafood" | "dairy_egg"
  | "grain_noodle" | "seasoning" | "processed" | "beverage" | "other";

export type Confidence = "high" | "medium" | "low";

/** 모델이 인식한 원본 결과 */
export interface RecognizedIngredient {
  id: string;                 // 클라이언트 생성 UUID
  name: string;               // 한국어 표준 명칭
  category: IngredientCategory;
  quantity: string | null;    // 예: "3개", "1팩"
  confidence: Confidence;
}

export interface RecognizeIngredientsResponse {
  isFoodImage: boolean;
  ingredients: RecognizedIngredient[];
  notes: string | null;
  meta: {
    model: string;            // 실제 사용된 모델 ID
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
  source: "ai" | "manual";    // AI 인식 vs 수동 추가
}
```

### 4.2 `POST /api/ingredients/recognize`

**Request**

```json
{
  "image": "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ...",
  "imageHash": "sha256:3f2a..."
}
```

**Response 200**

```json
{
  "isFoodImage": true,
  "ingredients": [
    { "id": "b1f0...", "name": "계란", "category": "dairy_egg", "quantity": "6개", "confidence": "high" },
    { "id": "7c9e...", "name": "대파", "category": "vegetable", "quantity": "1단", "confidence": "high" },
    { "id": "a42d...", "name": "김치", "category": "processed", "quantity": "1통", "confidence": "medium" },
    { "id": "e0b8...", "name": "두부", "category": "processed", "quantity": null, "confidence": "low" }
  ],
  "notes": "냉동실 칸은 보이지 않아 제외했습니다.",
  "meta": { "model": "google/gemma-3-27b-it:free", "latencyMs": 8421, "retried": false, "cached": false }
}
```

**Error Response (공통 형식)**

```json
{ "error": { "code": "RATE_LIMITED", "message": "요청이 많아 잠시 후 다시 시도해주세요.", "retryAfterSec": 30 } }
```

### 4.3 에러 코드표

| 코드 | HTTP | 의미 | 사용자 메시지 방향 |
|---|---|---|---|
| `INVALID_FILE_TYPE` | 400 | 허용되지 않는 형식 | JPG/PNG/WebP만 가능 |
| `FILE_TOO_LARGE` | 413 | 용량 초과 | 10MB 이하 사진 사용 |
| `NOT_FOOD_IMAGE` | 422 | 식품/냉장고 사진 아님 | 냉장고 내부 사진을 올려주세요 |
| `RATE_LIMITED` | 429 | 무료 모델 한도 초과 | 잠시 후 다시 시도, 쿨다운 표시 |
| `UPSTREAM_MODEL_ERROR` | 502 | OpenRouter/모델 오류, 타임아웃 | 일시적 오류, 재시도 |
| `PARSE_ERROR` | 502 | 재시도 후에도 JSON 파싱/검증 실패 | 다시 분석해주세요 |

---

## 5. 비기능 요구사항 · 보안 · 엣지 케이스

### 5.1 보안 및 프라이버시
- `OPENROUTER_API_KEY`는 서버 환경변수로만 사용하며 클라이언트 번들/응답에 노출하지 않는다.
- 업로드 이미지는 **메모리에서만 처리하고 디스크/DB/로그에 저장하지 않는다.** 로그에는 이미지 해시, 크기, 지연 시간만 기록한다.
- API 라우트에 IP 기준 간단한 Rate Limit(예: 분당 10회)을 두어 키 남용을 방지한다.
- 요청 본문 크기 제한(전처리 후 최대 약 4MB), MIME/매직 바이트 검증.
- UI에 "사진은 분석 후 저장되지 않습니다" 안내 문구 표시.
- 무료 모델 사용 시 OpenRouter/업스트림 제공자의 데이터 정책에 따라 프롬프트가 로깅될 수 있음을 개인정보 안내에 명시한다.

### 5.2 성능 / 가용성
- 타임아웃 30초, 분석 중 단계형 진행 표시("이미지 최적화 → AI 분석 중 → 결과 정리").
- 동일 이미지 해시 5분 캐시(서버 메모리 또는 클라이언트 세션).
- 분석 중 중복 요청 차단.

### 5.3 엣지 케이스

| 상황 | 처리 |
|---|---|
| 어둡거나 흐릿한 사진 | `notes`에 사유 표시, 재촬영 권유 배너 |
| 음식과 무관한 사진 | `isFoodImage=false` → `NOT_FOOD_IMAGE` 안내 |
| 빈 냉장고 / 인식된 재료 0개 | "재료를 찾지 못했어요" + 수동 추가 입력 유도 (2단계 진행은 수동 입력 1개 이상 필요) |
| 모델이 중복/유사 명칭 반환 | 서버에서 이름 정규화(공백 제거, 동의어 사전) 후 병합 |
| 모델이 스키마 밖 카테고리 반환 | `other`로 대체 |
| 40개 초과 반환 | 신뢰도 높은 순으로 40개로 절단 |
| 브라우저가 HEIC 등 미지원 형식 | 형식 오류 안내 |

---

## 6. 화면 구성 (UI 명세)

| 영역 | 구성 |
|---|---|
| 상단 헤더 | 로고, 단계 표시(1 인식 → 2 레시피 → 3 저장), (3단계에서 로그인 버튼 추가) |
| 업로드 영역 | 대형 드롭존, "사진 촬영/선택" 버튼, 붙여넣기 힌트, 샘플 이미지 버튼, 개인정보 안내 문구 |
| 미리보기 | 전처리된 이미지 썸네일, 교체/삭제 버튼, "재료 분석하기" 주 버튼 |
| 분석 진행 | 스켈레톤 + 단계 메시지, 취소 버튼 |
| 결과 리스트 | 인식 개수 요약, 정렬(신뢰도/카테고리), 재료 카드(편집/삭제), 수동 추가 입력, `notes` 배너 |
| 하단 고정 CTA | "이 재료로 레시피 추천받기 (N개)" — 재료 0개면 비활성 |
| 오류 상태 | 에러 코드별 안내 카드 + 재시도 버튼 + 쿨다운 타이머 |
| 반응형 | 모바일 우선(터치 타깃 44px 이상), 데스크톱은 좌측 이미지 / 우측 리스트 2단 |
| 접근성 | 업로드 영역 키보드 접근, 신뢰도는 색상 + 텍스트 라벨 병기, 대체 텍스트 제공 |

---

## 7. 수용 기준 및 테스트 시나리오

### 7.1 수용 기준 체크리스트
- [ ] JPEG/PNG/WebP 이미지를 카메라/파일/드래그앤드롭/붙여넣기/샘플로 입력할 수 있다.
- [ ] 10MB 초과 또는 비지원 형식은 업로드 전에 차단되고 안내가 표시된다.
- [ ] 클라이언트에서 긴 변 1024px, JPEG 0.8로 리사이징 후 전송한다.
- [ ] 서버가 `google/gemma-3-27b-it:free`를 `role: "user"` 단일 메시지(텍스트 + `image_url`)로 호출한다.
- [ ] 코드펜스/설명이 섞인 응답에서도 JSON을 추출하고 Zod로 검증하며, 실패 시 1회 재시도한다.
- [ ] API 키가 브라우저 네트워크 탭/번들에서 확인되지 않는다.
- [ ] `low` 신뢰도 재료가 시각적으로 구분된다.
- [ ] 재료 추가/수정/삭제/Undo가 동작하고, 확정 시 `ConfirmedIngredient[]`가 2단계로 전달된다.
- [ ] 429 응답 시 쿨다운 UI가 표시되고 중복 요청이 차단된다.
- [ ] 원본 이미지가 서버 디스크/DB/로그에 남지 않는다.

### 7.2 테스트 시나리오

| ID | 시나리오 | 기대 결과 |
|---|---|---|
| T1-01 | 재료가 가득한 냉장고 사진 업로드 | 5개 이상 재료 인식, 대부분 `high/medium` |
| T1-02 | 풍경 사진 업로드 | `NOT_FOOD_IMAGE` 안내, 업로드 화면 복귀 |
| T1-03 | 15MB PNG 선택 | `FILE_TOO_LARGE` 즉시 표시, 네트워크 요청 없음 |
| T1-04 | 모델 응답을 코드펜스로 감싼 JSON으로 모킹 | 정상 파싱 |
| T1-05 | 모델 응답을 깨진 JSON → 재시도 시 정상 JSON으로 모킹 | `retried: true`, 정상 결과 |
| T1-06 | 두 번 모두 깨진 JSON | `PARSE_ERROR` 안내 + 재분석 버튼 |
| T1-07 | OpenRouter 429 모킹 | `RATE_LIMITED`, 쿨다운 표시 |
| T1-08 | 인식 결과에서 재료 삭제 후 Undo | 항목 복구 |
| T1-09 | 수동 추가 "참기름" | `source: "manual"`로 확정 목록에 포함 |
| T1-10 | 재료 0개 상태에서 CTA | 비활성, 수동 추가 안내 |
| T1-11 | 동일 이미지 5분 내 재분석 | `meta.cached: true`, 즉시 응답(재분석 버튼으로 강제 갱신 가능) |
| T1-12 | 모바일 사파리/크롬에서 촬영 업로드 | 후면 카메라 실행, 정상 분석 |
