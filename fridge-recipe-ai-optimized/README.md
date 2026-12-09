# FridgeChef AI (냉장고 재료 인식 · 레시피 추천) — 최적화판

> 이 폴더는 [`fridge-recipe-ai`](../fridge-recipe-ai)를 **코드 리뷰 → 버그 · 성능 수정 → UX 개선** 순서로 다듬은 버전입니다.
>
> - **버그 · 보안**: 제외 재료 30개 초과 시 레시피 생성이 막히던 문제 수정, 서버에서 프로필 알레르기 강제 적용, `X-Forwarded-For` 신뢰 제한(`TRUST_PROXY`), 회원가입 · 재설정 Rate Limit, 프로덕션 기본 `Secure` 쿠키, 저장 트랜잭션 · 입력 길이 상한
> - **성능**: OpenRouter 호출에 요청 전체 55초 데드라인, 비동기 `scrypt`, Rate Limit 맵 정리, 저장 목록 SQL 페이지네이션, 공용 TTL 캐시 · OpenRouter 클라이언트, 토스트 Context 분리
> - **UX**: 원인과 다음 행동을 알려주는 에러 안내 · 대기 시간 카운트다운, "저장 중… / 저장됨" 상태, 모달 포커스 트랩 · Esc · 스크롤 잠금, 레시피 생성 경과 시간, 프로필 입력 상한 표시
> - 테스트: 14개 파일 107개 통과, `tsc --noEmit` 오류 없음

냉장고 사진 한 장에서 보유 식재료를 자동으로 인식하고, 가진 재료와 요리 조건에 맞는 레시피 3종을 추천하며, 마음에 드는 레시피를 개인 프로필과 내 레시피 북에 저장하는 웹 애플리케이션입니다.
OpenRouter API를 서버(Next.js Route Handler)에서만 호출해 API 키를 안전하게 격리하며, 로그인 없이도 1·2단계(재료 인식 · 레시피 생성)를 바로 체험할 수 있습니다.
모바일 카메라 촬영과 데스크톱 드래그앤드롭·붙여넣기를 모두 지원합니다.

<p>
  <img src="docs/images/main.png" alt="1단계 재료 인식 화면: 냉장고 사진 업로드, 카메라 촬영, 샘플 사진 체험 영역과 사진 미저장 안내" width="560" />
</p>

## 주요 기능

- **1단계 — 냉장고 사진 입력과 식재료 인식**: 카메라 촬영(`capture="environment"`), 파일 선택, 드래그앤드롭, 클립보드 붙여넣기(`Ctrl+V`), 번들 샘플 사진 2종을 지원합니다. 브라우저에서 긴 변 최대 1024px · JPEG 0.8로 리사이징한 뒤 OpenRouter Vision 모델로 전송합니다.
- **인식 결과 검수와 편집**: 신뢰도가 낮은(`low`) 재료는 주황색 테두리와 "확인 필요" 라벨로 상단에 강조합니다. 인라인으로 이름·수량·카테고리를 고치고, 빠진 재료는 자동완성으로 직접 추가할 수 있으며, 삭제 후 5초 동안 실행 취소(Undo)가 가능합니다.
- **2단계 — 맞춤 레시피 3종 생성**: 1단계에서 확정한 재료에 조리 시간(15/30/60분/제한 없음), 난이도, 음식 종류, 인분(1~4인분), 기본 양념 보유 가정, 빠른 프리셋 5종(`15분 컷`, `초보 요리`, `한 그릇 요리`, `다이어트식`, `술안주`)을 조합해 레시피 3종을 생성합니다.
- **보유 매칭률과 상세 체크리스트**: 기본 양념(`pantry`)을 제외한 보유 재료 매칭률(`matchRate`)과 추가 필요 재료 수를 계산해 보여 줍니다. 상세 모달에서는 보유·기본 양념·추가 필요 3그룹 체크리스트(세션 유지), 조리 단계·타이머, 대체 재료, 셰프 팁, AI 추정치 면책 고지를 제공합니다.
- **알레르기 이중 방어(Safety Guard)와 중복 제외**: 프롬프트 지시와 별개로 서버에서 동의어 사전(예: 새우 ↔ 쉬림프/대하, 땅콩 ↔ 피넛버터)을 검사해 제외·알레르기 재료가 포함된 레시피를 폐기하고 부족분을 보충 호출합니다. "다른 레시피 추천" 시 이전 메뉴 제목을 `excludeTitles`에 누적해 중복을 줄입니다.
- **3단계 — 사용자 프로필과 내 레시피 북**: 이메일 회원가입·로그인·비밀번호 재설정·회원 탈퇴(`ON DELETE CASCADE`)를 지원합니다. 비로그인 상태에서 저장을 누르면 저장 의도를 임시 보관했다가 로그인·가입 직후 자동으로 저장을 완료합니다(Pending Save Intent).
- **프로필 자동 프리필과 알레르기 잠금**: 프로필에 등록한 알레르기·비선호 재료·기본 인분·선호 요리·숙련도가 2단계 조건 폼에 자동 반영됩니다. 알레르기는 "프로필 알레르기 적용" 배지와 함께 잠금되어 2단계에서 임의로 해제할 수 없고, 비선호 재료는 1회성 해제가 가능합니다.
- **레시피 관리와 옵트인 스캔 히스토리**: `/saved`에서 제목·재료·태그·메모 검색, 즐겨찾기·종류·난이도·시간·별점 필터, 정렬, 커서 페이지네이션을 지원합니다. 상세 페이지(`/saved/[id]`)에서 별점(1~5), 개인 메모(최대 1,000자), 태그(최대 10개), 요리 완료 횟수 기록, 삭제 후 5초 실행 취소를 사용할 수 있습니다.
- **프라이버시와 장애 대응**: 냉장고 원본 사진은 메모리에서만 처리하고 디스크·DB·로그에 저장하지 않습니다. 동일 입력 5분 캐시, IP Rate Limit, OpenRouter `404`/`429`/`503` 폴백 모델 전환, `json_object` 파라미터 폴백, 추론 모델 지연 방지(`reasoning: { enabled: false }`)를 적용했습니다.

<p>
  <img src="docs/images/recipes.png" alt="2단계 레시피 추천 화면: 보유 재료 패널, 빠른 프리셋, 조리 시간·난이도·음식 종류·인분·알레르기 필터" width="560" />
</p>

## 기술 스택

| 구분 | 사용한 것 |
| --- | --- |
| 프레임워크 · 화면 | [Next.js](https://nextjs.org/) 15 (App Router), [React](https://react.dev/) 19, TypeScript 5 |
| 스타일 · 아이콘 | [Tailwind CSS](https://tailwindcss.com/) 3, [Lucide Icons](https://lucide.dev/) |
| 검증 | [Zod](https://zod.dev/) 3 (API 요청 · LLM JSON 응답 · 프로필/레시피 스키마) |
| AI 게이트웨이 | [OpenRouter API](https://openrouter.ai/) (서버사이드 전용 호출) |
| 인증 · 영구 저장 | Node 내장 SQLite (`node:sqlite`, `data/fridgechef.db`), `scrypt` 해싱, `HttpOnly` 세션 쿠키 |
| 클라우드 DB 마이그레이션 | Supabase / PostgreSQL 스키마 · RLS · 트리거 SQL ([`supabase/migrations/001_step3_schema.sql`](supabase/migrations/001_step3_schema.sql)) |
| 테스트 | [Vitest](https://vitest.dev/) 3, Testing Library, jsdom |

## 설치 및 시작

[Node.js](https://nodejs.org/) 22.5 이상(권장 24.x)과 OpenRouter API 키가 있다면 아래 명령으로 바로 실행할 수 있습니다.

```bash
git clone https://github.com/jangsooho1016-prog/Practical-_AI_Applications.git
cd Practical-_AI_Applications/fridge-recipe-ai-optimized
npm install
cp .env.example .env.local   # OPENROUTER_API_KEY 입력 후 저장
npm run dev
```

브라우저에서 <http://localhost:3000> 을 열면 1단계 재료 인식 화면이 나옵니다.

## 설치 방법

### 1. 준비물

- **Node.js 22.5 이상** (권장 24.x — 내장 `node:sqlite` 모듈 사용). 버전은 `node -v`로 확인합니다.
- **Git**
- **OpenRouter API 키** ([openrouter.ai](https://openrouter.ai/)에서 발급)

### 2. 내려받기와 의존성 설치

```bash
git clone https://github.com/jangsooho1016-prog/Practical-_AI_Applications.git
cd Practical-_AI_Applications/fridge-recipe-ai-optimized
npm install
```

### 3. 환경변수 설정

`.env.example`을 `.env.local`로 복사한 뒤 `OPENROUTER_API_KEY`를 입력합니다.

```env
OPENROUTER_API_KEY=sk-or-v1-your-api-key-here
OPENROUTER_VISION_MODEL=nvidia/nemotron-3.5-super-vl:free
OPENROUTER_VISION_FALLBACK_MODEL=openrouter/free
OPENROUTER_RECIPE_MODEL=nvidia/nemotron-3.5-lightning:free
OPENROUTER_RECIPE_FALLBACK_MODEL=openrouter/free
OPENROUTER_SITE_URL=http://localhost:3000
OPENROUTER_APP_TITLE=FridgeChef AI
```

| 변수 | 설명 | 비고 |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | OpenRouter API 키 (서버 전용) | 브라우저 번들에 포함되지 않음 |
| `OPENROUTER_VISION_MODEL` | 1단계 이미지 인식 모델 ID | 코드 기본값 `google/gemma-3-27b-it:free` |
| `OPENROUTER_VISION_FALLBACK_MODEL` | 1단계 404/429/503 시 대체 모델 | 예: `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` |
| `OPENROUTER_RECIPE_MODEL` | 2단계 레시피 생성 모델 ID | 코드 기본값 `deepseek/deepseek-chat-v3.1:free` |
| `OPENROUTER_RECIPE_FALLBACK_MODEL` | 2단계 404/429/503 시 대체 모델 | 예: `openrouter/free` |
| `FRIDGECHEF_DB_PATH` | SQLite 파일 경로 (선택) | 기본값 `./data/fridgechef.db` |
| `COOKIE_SECURE` | 세션 쿠키 `Secure` 속성 (선택) | 프로덕션에서 기본 켜짐, HTTPS가 없을 때만 `false` |
| `TRUST_PROXY` | 리버스 프록시의 `X-Forwarded-For`를 신뢰할지 (선택) | 기본 `false` (Vercel은 자동 신뢰). Nginx 등 프록시 뒤 배포 시 `true` |
| `ALLOW_DEV_RESET_TOKEN` | 로컬 개발에서 비밀번호 재설정 토큰을 응답에 포함 (선택) | 기본 `false`, 프로덕션에서는 항상 무시 |

> OpenRouter의 `:free` 모델은 카탈로그 정책에 따라 무료 제공이 종료(404)될 수 있습니다. 무료 티어에서는 `.env.example`의 대체 무료 모델을 사용하고, 유료 크레딧을 보유한 경우 `google/gemma-3-27b-it` · `deepseek/deepseek-chat-v3.1` 등으로 환경변수만 바꿔 바로 전환할 수 있습니다.

### 4. 실행과 배포용 빌드

```bash
npm run dev       # 개발 서버 (http://localhost:3000)
npm run build     # 프로덕션 빌드
npm run start     # 프로덕션 서버 실행
```

### 5. 테스트

| 명령 | 하는 일 |
| --- | --- |
| `npm test` | 전체 단위 · API · UI 테스트 실행 (Vitest, 14개 파일 107개 테스트) |
| `npx vitest run tests/parse-recipes.test.ts` | 특정 테스트 파일 하나만 실행 |
| `npm run typecheck` | TypeScript 정적 타입 검사 (`tsc --noEmit`) |
| `npm run build` | Next.js 프로덕션 빌드 및 번들 검증 |

## 사용법

### 1단계: 냉장고 사진으로 재료 인식 (`/`)

1. 냉장고 사진을 끌어다 놓거나 **사진 선택** / **카메라 촬영** / `Ctrl+V` 붙여넣기 / **샘플 사진으로 체험하기**를 누릅니다.
2. **재료 분석하기**를 누르면 서버가 OpenRouter Vision 모델로 식재료 목록을 추출합니다.
3. 주황색 **확인 필요** 항목을 우선 검토하고, 클릭해 이름·수량·카테고리를 수정하거나 빠진 재료를 직접 추가합니다.
4. 하단 **이 재료로 레시피 추천받기**를 눌러 2단계로 이동합니다.

### 2단계: 맞춤 레시피 추천 (`/recipes`)

1. 1단계에서 가져온 보유 재료 칩을 확인하거나 이 화면에서 바로 추가·제거합니다.
2. 빠른 프리셋(`15분 컷`, `초보 요리` 등)이나 조리 시간·난이도·음식 종류·인분·제외 재료/알레르기·기본 양념 토글을 고릅니다.
3. **레시피 추천받기**를 누르면 3종의 레시피 카드가 매칭률과 함께 표시됩니다.
4. **자세히 보기**에서 3그룹 재료 체크리스트, 조리 단계, 대체 재료, 셰프 팁을 확인하고, 마음에 들지 않으면 **다른 레시피 추천**으로 겹치지 않는 새 메뉴를 받습니다.
5. 마음에 드는 레시피의 **저장**을 누르면 로그인 후 자동으로 내 레시피 북에 저장됩니다.

### 3단계: 프로필 설정과 내 레시피 북 (`/profile`, `/saved`)

1. 상단 **로그인** 버튼(또는 레시피 저장 시 뜨는 모달)에서 이메일과 비밀번호(영문+숫자 8자 이상)로 가입합니다. 최초 가입 후 3단계 온보딩에서 알레르기·비선호 재료·기본 인분을 설정하거나 건너뛸 수 있습니다.
2. **프로필 설정(`/profile`)**에서 알레르기·식단·선호 요리·스캔 히스토리 저장 옵트인을 언제든 수정하고, 필요 시 비밀번호 확인 후 계정을 영구 삭제할 수 있습니다.
3. **내 레시피 북(`/saved`)**에서 저장한 레시피를 검색·필터·정렬하고, 상세 화면(`/saved/[id]`)에서 즐겨찾기, 별점(1~5), 메모, 태그, **요리했어요** 기록을 남깁니다.

### 저장 데이터

로컬 실행 시 영구 데이터는 `data/fridgechef.db`(SQLite)에 저장되며, 브라우저 세션 상태는 `sessionStorage`에 보관합니다. Supabase/PostgreSQL로 전환할 때는 [`supabase/migrations/001_step3_schema.sql`](supabase/migrations/001_step3_schema.sql)을 그대로 적용할 수 있습니다.

| 저장 위치 | 키 / 테이블 | 내용 |
| --- | --- | --- |
| SQLite (`data/fridgechef.db`) | `users`, `sessions`, `password_resets` | 사용자 계정(`scrypt` 해시), 세션 토큰 해시, 비밀번호 재설정 토큰 |
| SQLite (`data/fridgechef.db`) | `profiles` | 닉네임, 식단, 알레르기, 비선호 재료, 선호 요리, 기본 인분, 숙련도 |
| SQLite (`data/fridgechef.db`) | `saved_recipes` | 저장된 `GeneratedRecipe`(`schemaVersion: 1`), 별점, 메모, 태그, 요리 횟수 |
| SQLite (`data/fridgechef.db`) | `scan_histories` | 옵트인 재료 텍스트 히스토리 (최근 20건, 원본 이미지 미저장) |
| 브라우저 `sessionStorage` | `fridgechef_confirmed_ingredients` | 1단계 → 2단계 확정 재료 목록 |
| 브라우저 `sessionStorage` | `fridgechef_recipe_checklist` | 레시피 상세 재료 체크리스트 상태 |
| 브라우저 `sessionStorage` | `fridgechef_pending_save` | 비로그인 저장 클릭 후 로그인 완료 시 자동 저장할 레시피 |

## 폴더 구조

```text
public/samples/              체험용 샘플 냉장고 사진 2종
docs/images/                 README 화면 스크린샷
src/app/
├── page.tsx                 1단계 냉장고 사진 재료 인식 화면 (/)
├── recipes/page.tsx         2단계 맞춤 레시피 생성 화면 (/recipes)
├── saved/                   3단계 내 레시피 북 (/saved) 및 상세 (/saved/[id])
├── profile/page.tsx         3단계 사용자 프로필 설정 · 계정 삭제 (/profile)
└── api/
    ├── ingredients/recognize/  1단계 OpenRouter Vision API (POST)
    ├── recipes/generate/       2단계 OpenRouter Recipe API (POST)
    ├── auth/                   회원가입 · 로그인 · 로그아웃 · 세션 · 비밀번호 재설정
    ├── account/                회원 탈퇴 (DELETE, CASCADE)
    ├── profile/                프로필 조회 · 수정 (GET, PATCH)
    ├── saved-recipes/          레시피 저장 · 목록 · 상세 · 수정 · 소프트 삭제/복구
    └── scan-histories/         옵트인 재료 스캔 히스토리
src/components/              단계별 UI 컴포넌트 (업로드, 재료 편집, 필터, 카드, 모달, 프로필, 저장 목록)
src/context/                 FridgeContext (확정 재료), AuthContext (세션 · 모달 · 자동 저장)
src/hooks/                   useSaveRecipe, useRecipeChecklist
src/lib/                     OpenRouter 클라이언트, 프롬프트, JSON 파서, Safety Guard, SQLite, 인증/리포지토리
src/types/                   단계별 데이터 계약 TypeScript 타입
supabase/migrations/         Supabase/PostgreSQL용 스키마 · RLS · 트리거 SQL
tests/                       단위 · API · 통합 UI 테스트 (12개 파일, 81개 테스트)
PRD_step1.md                 1단계 기획서 (이미지 입력 및 재료 인식)
PRD_step2.md                 2단계 기획서 (재료 기반 레시피 생성)
PRD_step3.md                 3단계 기획서 (사용자 프로필 및 레시피 저장)
```

단계별 상세 요구사항과 수용 기준은 [`PRD_step1.md`](PRD_step1.md), [`PRD_step2.md`](PRD_step2.md), [`PRD_step3.md`](PRD_step3.md)에 정리되어 있습니다.

## 라이선스

[MIT License](LICENSE) © 2026 jangsooho1016-prog

누구나 이 코드를 쓰고, 고치고, 배포할 수 있습니다. 다만 저작권 표시와 라이선스 문구를 함께 남겨야 합니다.
