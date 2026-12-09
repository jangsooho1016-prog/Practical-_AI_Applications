# PRD Step 3 — 사용자 프로필 및 레시피 저장 (FridgeChef AI)

| 항목 | 내용 |
|---|---|
| 문서 버전 | v1.0 |
| 작성일 | 2026-12-09 |
| 단계 | 3 / 3 (인증 · 프로필 · 레시피 저장) |
| AI 모델 | 없음 (인증/DB 중심). 1~2단계의 AI 기능은 그대로 사용 |
| 선행 문서 | `PRD_step1.md` (재료 인식), `PRD_step2.md` (레시피 생성) |

---

## 1. 문서 개요 및 통합 구조

### 1.1 목표
사용자 계정과 프로필을 도입하여 (1) 2단계에서 생성한 레시피를 **영구 저장·관리**하고, (2) 프로필(알레르기, 비선호 재료, 선호 요리 등)을 2단계 조건에 **자동 반영**해 개인화된 추천 경험을 제공한다.

### 1.2 점진적 온보딩 (Progressive Engagement)
- **Guest Mode 유지**: 1~2단계(인식, 레시피 생성)는 로그인 없이 사용할 수 있다. 가입 장벽을 낮추기 위함이다.
- **로그인 시점**: 사용자가 "저장하기"를 누르거나 프로필 메뉴에 접근할 때 로그인을 유도한다.
- **Pending Save Intent**: 비로그인 상태에서 저장을 누르면 해당 레시피를 임시 보관(sessionStorage)하고 로그인/가입 후 **자동으로 저장을 완료**한다.

### 1.3 범위

**In-Scope**
- 회원가입/로그인/로그아웃/비밀번호 재설정/회원 탈퇴
- 사용자 프로필 CRUD (식단·알레르기·비선호 재료 등)
- 레시피 저장·조회·검색·필터·즐겨찾기·메모·별점·요리 완료 기록·태그·삭제
- 프로필의 2단계 조건 자동 프리필
- (선택) 최근 재료 스캔 히스토리 (재료 텍스트만 저장)

**Out-of-Scope**
- 레시피 공유/커뮤니티/댓글, 결제/구독
- 원본 냉장고 사진 저장
- 오프라인 동기화, 네이티브 앱
- 장보기 목록, 식단 캘린더 (후속 로드맵)

### 1.4 성공 지표 (KPI)

| 지표 | 목표 |
|---|---|
| 레시피 상세 조회 후 저장 전환율 | 15% 이상 |
| 비로그인 저장 시도 → 가입/로그인 후 저장 완료율 (Pending Save Intent) | 50% 이상 |
| 가입 사용자 중 프로필 설정 완료율 | 60% 이상 |
| 저장 레시피 목록 API 응답 (p95) | 300ms 이하 |
| 재방문 사용자 중 저장 레시피 재열람 비율 | 40% 이상 |

### 1.5 권장 기술 스택

| 영역 | 선택 |
|---|---|
| 인증/DB | Supabase (PostgreSQL + Supabase Auth + Row Level Security) |
| 대안 | Auth.js + Prisma + PostgreSQL (직접 RLS 대신 서버 코드에서 소유권 검증 강제) |
| 클라이언트 | Next.js (App Router), `@supabase/ssr` 쿠키 기반 세션, Zod |

```env
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=...        # 공개 가능, RLS로 보호
SUPABASE_SERVICE_ROLE_KEY=...            # 서버 전용. 계정 삭제 등 관리 작업에만 사용
```

---

## 2. 사용자 스토리 및 UX 플로우

### 2.1 사용자 스토리

| ID | 스토리 |
|---|---|
| US-3.1 | 사용자로서, 이메일(또는 소셜 계정)로 간편하게 가입/로그인하고 싶다. |
| US-3.2 | 사용자로서, 알레르기와 먹지 않는 재료를 프로필에 한 번만 등록하면 매번 자동 적용되길 원한다. |
| US-3.3 | 사용자로서, 마음에 드는 레시피를 저장하고 다음에 다시 보고 싶다. |
| US-3.4 | 사용자로서, 로그인 전에 눌렀던 저장도 로그인 후 자동으로 완료되길 원한다. |
| US-3.5 | 사용자로서, 저장한 레시피를 검색/필터/즐겨찾기로 쉽게 찾고 싶다. |
| US-3.6 | 사용자로서, 레시피에 내 메모와 별점을 남기고 요리해 본 기록을 쌓고 싶다. |
| US-3.7 | 사용자로서, 계정과 모든 데이터를 언제든 삭제하고 싶다. |

### 2.2 인증 · 저장 · 개인화 플로우

```mermaid
flowchart TD
    A["1~2단계: Guest로 재료 인식 및 레시피 생성"] --> B["레시피 상세에서 저장 클릭"]
    B --> C{"로그인 상태?"}
    C -->|"예"| D["POST /api/saved-recipes"]
    C -->|"아니오"| E["Pending Save Intent를 sessionStorage에 보관"]
    E --> F["로그인 / 회원가입 모달"]
    F --> G{"인증 성공?"}
    G -->|"아니오"| F
    G -->|"예"| H{"프로필 존재?"}
    H -->|"아니오: 최초 가입"| I["프로필 온보딩 (건너뛰기 가능)"]
    H -->|"예"| J["Pending Save Intent 확인"]
    I --> J
    J -->|"있음"| D
    J -->|"없음"| K["이전 화면 복귀"]
    D --> L{"저장 결과"}
    L -->|"201 생성"| M["저장 완료 토스트 + 내 레시피 북 링크"]
    L -->|"409 중복"| N["이미 저장됨 안내"]
    M --> O["내 레시피 북 /saved"]
    O --> P["검색 / 필터 / 즐겨찾기 / 메모 / 별점 / 요리 완료 / 삭제"]
    Q["프로필 설정"] --> R["2단계 조건 폼 자동 프리필"]
```

```mermaid
sequenceDiagram
    participant U as 사용자
    participant FE as Next.js 클라이언트
    participant API as Next.js API
    participant AUTH as Supabase Auth
    participant DB as PostgreSQL (RLS)
    U->>FE: 저장 클릭 (비로그인)
    FE->>FE: Pending Save Intent 저장
    FE->>AUTH: 로그인 / 가입
    AUTH-->>FE: 세션 쿠키
    FE->>API: POST /api/saved-recipes (recipe, context)
    API->>AUTH: 세션 검증
    API->>DB: INSERT (user_id = auth.uid())
    DB-->>API: 저장된 레코드
    API-->>FE: 201 Created
    FE-->>U: 저장 완료 토스트
```

---

## 3. 기능 요구사항

### FR-3.1 사용자 인증

| 기능 | 상세 |
|---|---|
| 회원가입 | 이메일 + 비밀번호(최소 8자, 영문/숫자 포함), 이메일 인증 메일 발송. 선택: Google/Kakao OAuth |
| 로그인 | 이메일/비밀번호, (선택) 소셜 로그인. 실패 5회 시 임시 지연 |
| 로그아웃 | 세션 쿠키 폐기, Guest 상태 복귀 (1~2단계 진행 상태는 유지하지 않음) |
| 비밀번호 재설정 | 이메일 링크 방식 |
| 세션 관리 | `@supabase/ssr` 쿠키 기반, 서버 컴포넌트/Route Handler에서 세션 검증, 토큰 자동 갱신 |
| 회원 탈퇴 | `DELETE /api/account` — 비밀번호(또는 재인증) 확인 후 계정 및 모든 연관 데이터 완전 삭제 (CASCADE) |
| 보호 라우트 | `/saved`, `/profile`은 비로그인 시 로그인 모달 후 복귀(redirect-back) |

### FR-3.2 사용자 프로필 CRUD

**프로필 필드**

| 필드 | 타입/옵션 | 비고 |
|---|---|---|
| 닉네임 | 문자열 2~20자 | 필수, 가입 시 이메일 앞부분으로 기본값 |
| 식단 유형 | 일반 / 채식 / 비건 / 페스코 / 저탄수 / 기타 | 기본: 일반 |
| 알레르기 목록 | 태그 배열 (땅콩, 우유, 계란, 갑각류, 밀, 대두, 견과류 등 + 직접 입력) | **2단계 필수 제외로 적용** |
| 비선호 재료 | 태그 배열 | 2단계 제외 재료로 적용 |
| 선호 요리 종류 | 한식/양식/중식/일식/간식·안주 (다중 선택) | 2단계 음식 종류 기본값(1개 선택 시) |
| 기본 인분 | 1~4 | 2단계 인분 기본값 |
| 요리 숙련도 | 초보 / 중급 / 고급 | 2단계 난이도 기본값 매핑 (초보 → easy, 중급 → medium, 고급 → any) |
| 기본 양념 보유 여부 | boolean | 2단계 `assumePantry` 기본값 |

**온보딩**: 최초 가입 직후 3단계 이내 짧은 설문(알레르기 → 비선호 재료 → 기본 인분/선호 요리). **건너뛰기** 가능하며 이후 `/profile`에서 언제든 수정한다.

**동작**: `GET /api/profile`(조회), `PATCH /api/profile`(부분 수정). 프로필 레코드는 가입 시 트리거로 자동 생성한다.

### FR-3.3 레시피 저장 및 관리

**저장**
- 2단계 `GeneratedRecipe`(`schemaVersion: 1`)를 `recipe_data`(JSONB)로 저장하고 조회/필터용 메타 컬럼(`title`, `cuisine`, `difficulty`, `total_time_minutes` 등)을 비정규화하여 함께 저장한다.
- 생성 당시 컨텍스트(`source_ingredients`, `preferences_snapshot`, `ai_model`)도 함께 저장한다.
- **중복 방지**: 동일 사용자 + 동일 `content_hash`(제목 + 재료명 목록 정규화 해시)는 `409 Conflict`로 응답하고 UI는 "이미 저장된 레시피예요"를 표시한다.
- 사용자당 저장 개수 상한: 500개 (설정값). 초과 시 `403 SAVE_LIMIT_EXCEEDED`.

**내 레시피 북 (`/saved`)**

| 기능 | 상세 |
|---|---|
| 목록 | 카드 그리드/리스트, 제목·요약·시간·난이도·별점·즐겨찾기 표시 |
| 검색 | 제목/요약/재료명/태그/메모 부분 일치 |
| 필터 | 즐겨찾기, 음식 종류, 난이도, 조리 시간(15/30/60 이하), 태그, 별점 |
| 정렬 | 최근 저장순(기본), 최근 요리순, 별점순, 조리 시간순 |
| 페이지네이션 | 커서 또는 offset 기반, 페이지당 12개, 무한 스크롤 선택 |
| 상세 | 2단계 상세 UI 재사용(저장된 `recipe_data` 기반), 재료 체크리스트 상태는 로컬 |
| 즐겨찾기 | 토글 |
| 개인 메모 | 최대 1,000자 |
| 별점 | 1~5 (미평가 null) |
| 요리 완료 | "요리했어요" 버튼 → `cook_count` +1, `last_cooked_at` 갱신 |
| 태그 | 사용자 정의 태그(최대 10개, 각 1~20자) |
| 삭제 | 확인 다이얼로그 후 삭제, 삭제 직후 Undo 5초(소프트 삭제 후 영구 삭제 배치, 또는 클라이언트 지연 호출 중 택1) |

### FR-3.4 2단계 파이프라인 연동 및 선택 확장

**프로필 기반 프리필**

| 프로필 | → 2단계 조건 |
|---|---|
| 알레르기 목록 | `excludedIngredients`에 병합, **"프로필 알레르기 적용" 배지** 표시 및 해제 불가(경고 확인 후 이번만 해제는 허용하지 않음) |
| 비선호 재료 | `excludedIngredients`에 병합 (이번 한 번 해제 가능 — 1회성 오버라이드) |
| 기본 인분 | `servings` 기본값 |
| 선호 요리 | `cuisine` 기본값 (1개 선택 시) |
| 숙련도 | `difficulty` 기본값 |
| 기본 양념 보유 | `assumePantry` 기본값 |

- 사용자는 레시피 생성 화면에서 **1회성 오버라이드**가 가능하다(인분/시간/난이도/음식 종류/비선호 재료). 오버라이드는 프로필을 변경하지 않는다.
- 알레르기는 안전 정책상 오버라이드 불가이며, 변경하려면 프로필에서 수정한다.
- 프리필은 2단계의 `initialPreferences` 주입 지점을 통해 구현한다.
- 비로그인(Guest)은 기존 2단계 기본값을 그대로 사용한다.

**(선택) 최근 재료 스캔 히스토리**
- 1단계에서 확정된 `ConfirmedIngredient[]`를 로그인 사용자에 한해 `scan_histories`에 저장(최근 20건 유지).
- **원본 이미지는 저장하지 않는다.** 재료 텍스트(이름, 카테고리, 수량)만 저장한다.
- 용도: "지난번 재료로 다시 레시피 추천받기". 사용자는 히스토리 전체 삭제 가능.
- 기본 OFF 옵트인 설정(`profiles.save_scan_history`)으로 제공한다.

---

## 4. 데이터베이스 스키마 설계

### 4.1 ER 다이어그램

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "1 to 1"
    AUTH_USERS ||--o{ SAVED_RECIPES : "소유"
    AUTH_USERS ||--o{ SCAN_HISTORIES : "소유"

    AUTH_USERS {
        uuid id PK
        text email
    }
    PROFILES {
        uuid id PK "auth.users.id 와 동일"
        text nickname
        text diet_type
        text[] allergies
        text[] disliked_ingredients
        text[] preferred_cuisines
        int default_servings
        text cooking_level
        boolean assume_pantry
        boolean save_scan_history
        timestamptz created_at
        timestamptz updated_at
    }
    SAVED_RECIPES {
        uuid id PK
        uuid user_id FK
        text title
        text summary
        text cuisine
        text difficulty
        int total_time_minutes
        int servings
        jsonb recipe_data
        int schema_version
        text content_hash
        jsonb source_ingredients
        jsonb preferences_snapshot
        text ai_model
        boolean is_favorite
        smallint rating
        text memo
        text[] tags
        int cook_count
        timestamptz last_cooked_at
        timestamptz deleted_at
        timestamptz created_at
        timestamptz updated_at
    }
    SCAN_HISTORIES {
        uuid id PK
        uuid user_id FK
        jsonb ingredients
        timestamptz created_at
    }
```

### 4.2 테이블 명세

**`profiles`**

| 컬럼 | 타입 | 제약 | 기본값 | 설명 |
|---|---|---|---|---|
| `id` | uuid | PK, FK → `auth.users(id)` ON DELETE CASCADE | — | 사용자 ID와 동일 |
| `nickname` | text | NOT NULL, 길이 2~20 | 이메일 앞부분 | 표시 이름 |
| `diet_type` | text | CHECK IN (`general`,`vegetarian`,`vegan`,`pescatarian`,`low_carb`,`other`) | `general` | 식단 유형 |
| `allergies` | text[] | NOT NULL | `{}` | 알레르기 목록 |
| `disliked_ingredients` | text[] | NOT NULL | `{}` | 비선호 재료 |
| `preferred_cuisines` | text[] | NOT NULL | `{}` | `korean`,`western`,`chinese`,`japanese`,`snack` |
| `default_servings` | int | CHECK 1~4 | 2 | 기본 인분 |
| `cooking_level` | text | CHECK IN (`beginner`,`intermediate`,`advanced`) | `beginner` | 숙련도 |
| `assume_pantry` | boolean | NOT NULL | true | 기본 양념 보유 가정 |
| `save_scan_history` | boolean | NOT NULL | false | 스캔 히스토리 저장 옵트인 |
| `created_at` / `updated_at` | timestamptz | NOT NULL | `now()` | 감사 컬럼 |

**`saved_recipes`**

| 컬럼 | 타입 | 제약 | 기본값 | 설명 |
|---|---|---|---|---|
| `id` | uuid | PK | `gen_random_uuid()` | 저장 레시피 ID |
| `user_id` | uuid | NOT NULL, FK → `auth.users(id)` ON DELETE CASCADE | `auth.uid()` | 소유자 |
| `title` | text | NOT NULL | — | 2단계 `title` |
| `summary` | text | NOT NULL | `''` | 2단계 `summary` |
| `cuisine` | text | NOT NULL | `other` | 2단계 `cuisine` |
| `difficulty` | text | CHECK IN (`easy`,`medium`,`hard`) | — | 2단계 `difficulty` |
| `total_time_minutes` | int | CHECK > 0 | — | 2단계 `totalTimeMinutes` |
| `servings` | int | CHECK > 0 | — | 2단계 `servings` |
| `recipe_data` | jsonb | NOT NULL | — | `GeneratedRecipe` 전체 (`schemaVersion` 포함) |
| `schema_version` | int | NOT NULL | 1 | `recipe_data.schemaVersion` 복제 |
| `content_hash` | text | NOT NULL | — | 중복 방지 해시 |
| `source_ingredients` | jsonb | NULL | — | 생성 당시 `ConfirmedIngredient[]` |
| `preferences_snapshot` | jsonb | NULL | — | 생성 당시 `RecipePreferences` |
| `ai_model` | text | NULL | — | 2단계 `meta.model` |
| `is_favorite` | boolean | NOT NULL | false | 즐겨찾기 |
| `rating` | smallint | CHECK 1~5, NULL 허용 | NULL | 별점 |
| `memo` | text | CHECK 길이 ≤ 1000 | NULL | 개인 메모 |
| `tags` | text[] | NOT NULL, 최대 10개 | `{}` | 사용자 태그 |
| `cook_count` | int | NOT NULL, CHECK ≥ 0 | 0 | 요리 완료 횟수 |
| `last_cooked_at` | timestamptz | NULL | NULL | 최근 요리일 |
| `deleted_at` | timestamptz | NULL | NULL | 소프트 삭제 시각 (Undo용) |
| `created_at` / `updated_at` | timestamptz | NOT NULL | `now()` | 감사 컬럼 |

**`scan_histories` (선택)**

| 컬럼 | 타입 | 제약 | 기본값 | 설명 |
|---|---|---|---|---|
| `id` | uuid | PK | `gen_random_uuid()` | |
| `user_id` | uuid | NOT NULL, FK → `auth.users(id)` ON DELETE CASCADE | `auth.uid()` | |
| `ingredients` | jsonb | NOT NULL | — | `ConfirmedIngredient[]` (이미지 없음) |
| `created_at` | timestamptz | NOT NULL | `now()` | 최근 20건만 유지 |

### 4.3 SQL 예시 (인덱스 · RLS)

```sql
-- 중복 방지 (삭제되지 않은 레코드 기준)
create unique index saved_recipes_user_hash_uq
  on saved_recipes (user_id, content_hash) where deleted_at is null;

-- 목록 조회 최적화
create index saved_recipes_user_created_idx
  on saved_recipes (user_id, created_at desc) where deleted_at is null;
create index saved_recipes_user_fav_idx
  on saved_recipes (user_id, is_favorite) where deleted_at is null;
create index saved_recipes_tags_gin on saved_recipes using gin (tags);
create index saved_recipes_search_idx
  on saved_recipes using gin (to_tsvector('simple', title || ' ' || summary));

-- Row Level Security
alter table profiles        enable row level security;
alter table saved_recipes   enable row level security;
alter table scan_histories  enable row level security;

create policy "profiles_select_own" on profiles
  for select using (auth.uid() = id);
create policy "profiles_update_own" on profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

create policy "recipes_select_own" on saved_recipes
  for select using (auth.uid() = user_id);
create policy "recipes_insert_own" on saved_recipes
  for insert with check (auth.uid() = user_id);
create policy "recipes_update_own" on saved_recipes
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "recipes_delete_own" on saved_recipes
  for delete using (auth.uid() = user_id);

create policy "scan_all_own" on scan_histories
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 가입 시 프로필 자동 생성
create function handle_new_user() returns trigger as $$
begin
  insert into profiles (id, nickname)
  values (new.id, split_part(new.email, '@', 1));
  return new;
end; $$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();
```

> [!NOTE]
> 프로필 INSERT/DELETE는 트리거와 계정 삭제 로직(서버, service role)만 수행하므로 클라이언트용 INSERT/DELETE 정책은 두지 않는다. 닉네임 길이 등 제약은 CHECK 제약과 Zod로 이중 검증한다.

### 4.4 `recipe_data` 스키마 버전 관리 전략
- `recipe_data.schemaVersion`과 `schema_version` 컬럼을 항상 동기화한다. 현재 버전은 **1** (`PRD_step2.md`의 `GeneratedRecipe`).
- 스키마 변경 시 새 버전 번호를 부여하고, 읽기 경로에 **버전별 업그레이드 함수**(`upgradeRecipe(v1 → v2)`)를 두어 구버전 데이터를 읽는 시점에 변환한다. 대량 마이그레이션은 필요 시 배치로 수행한다.
- 하위 호환이 깨지는 변경만 버전을 올리고, 필드 추가(선택 필드)는 버전 유지.
- 저장 API는 Zod로 `GeneratedRecipe`를 재검증하며, 클라이언트가 보낸 `matchRate` 등 서버 계산 값은 신뢰하지 않고 서버에서 재계산한다.

---

## 5. API 명세

모든 API는 세션 쿠키 인증이며 오류 형식은 `{ "error": { "code": "...", "message": "..." } }`로 통일한다.

### 5.1 엔드포인트 요약

| 구분 | Method | Path | 설명 | 인증 |
|---|---|---|---|---|
| Auth | — | Supabase Auth SDK | 가입/로그인/로그아웃/재설정 (클라이언트 SDK + 콜백 라우트 `/auth/callback`) | — |
| Profile | GET | `/api/profile` | 내 프로필 조회 | 필요 |
| Profile | PATCH | `/api/profile` | 프로필 부분 수정 | 필요 |
| Account | DELETE | `/api/account` | 회원 탈퇴(완전 삭제) | 필요 |
| Recipes | POST | `/api/saved-recipes` | 레시피 저장 | 필요 |
| Recipes | GET | `/api/saved-recipes` | 목록 조회(검색/필터/정렬/페이지) | 필요 |
| Recipes | GET | `/api/saved-recipes/:id` | 상세 조회 | 필요 |
| Recipes | PATCH | `/api/saved-recipes/:id` | 즐겨찾기/메모/별점/태그/요리 완료 수정 | 필요 |
| Recipes | DELETE | `/api/saved-recipes/:id` | 삭제(소프트 삭제 후 영구 삭제) | 필요 |
| History | GET/POST/DELETE | `/api/scan-histories` | (선택) 스캔 히스토리 | 필요 |

### 5.2 주요 Request / Response 예시

**`GET /api/profile` → 200**

```json
{
  "id": "5b0d...",
  "nickname": "민지",
  "dietType": "general",
  "allergies": ["땅콩", "새우"],
  "dislikedIngredients": ["고수"],
  "preferredCuisines": ["korean", "japanese"],
  "defaultServings": 2,
  "cookingLevel": "beginner",
  "assumePantry": true,
  "saveScanHistory": false
}
```

**`PATCH /api/profile`**

```json
{ "allergies": ["땅콩", "새우", "우유"], "defaultServings": 3 }
```
→ 200 (갱신된 프로필 전체)

**`POST /api/saved-recipes`**

```json
{
  "recipe": { "schemaVersion": 1, "tempId": "0d6f...", "title": "참치김치덮밥", "...": "GeneratedRecipe 전체" },
  "context": {
    "sourceIngredients": [{ "name": "김치", "category": "processed", "quantity": "1통", "source": "ai" }],
    "preferences": { "maxTimeMinutes": 30, "difficulty": "easy", "cuisine": "korean", "servings": 2, "excludedIngredients": ["땅콩"], "assumePantry": true },
    "aiModel": "deepseek/deepseek-chat-v3.1:free"
  }
}
```
→ **201**

```json
{ "id": "9a7c...", "title": "참치김치덮밥", "isFavorite": false, "rating": null, "cookCount": 0, "createdAt": "2026-12-09T21:00:00+09:00" }
```

**`GET /api/saved-recipes?q=김치&favorite=true&cuisine=korean&maxTime=30&sort=recent&limit=12&cursor=...` → 200**

```json
{
  "items": [
    {
      "id": "9a7c...", "title": "참치김치덮밥", "summary": "...", "cuisine": "korean",
      "difficulty": "easy", "totalTimeMinutes": 15, "servings": 2,
      "isFavorite": true, "rating": 4, "tags": ["간단", "자취"],
      "cookCount": 2, "lastCookedAt": "2026-12-10T19:00:00+09:00", "createdAt": "2026-12-09T21:00:00+09:00"
    }
  ],
  "nextCursor": "eyJ...",
  "total": 27
}
```
(목록 응답에는 `recipe_data` 전체를 포함하지 않고 상세 조회에서만 반환하여 payload를 줄인다.)

**`PATCH /api/saved-recipes/:id`**

```json
{ "isFavorite": true, "rating": 5, "memo": "대파를 더 넣으면 좋음", "tags": ["자취", "간단"] }
```
```json
{ "markCooked": true }
```
→ 200 (`cookCount`/`lastCookedAt` 갱신 포함된 레코드)

### 5.3 HTTP 상태 코드

| 코드 | 사용처 |
|---|---|
| 200 / 201 / 204 | 성공 / 생성 / 삭제 성공 |
| 400 | 요청 검증 실패 (Zod) |
| `401` | 세션 없음/만료 → 클라이언트는 로그인 모달 표시 |
| `403` | 타인 리소스 접근 시도, `SAVE_LIMIT_EXCEEDED` |
| `404` | 존재하지 않거나 소유하지 않은 리소스 (존재 여부 비노출을 위해 타인 리소스도 404 사용 가능) |
| `409` | 중복 저장(`content_hash` 충돌) |
| 429 | API Rate Limit 초과 |

---

## 6. 보안 · 개인정보 · 비기능 요구사항

### 6.1 보안
- **소유권 강제**: DB 레벨 RLS(`auth.uid() = user_id`)와 서버 코드의 소유권 검증을 이중 적용한다. 대안 스택(Prisma)에서는 모든 쿼리에 `userId` 조건을 필수 포함한다.
- `SUPABASE_SERVICE_ROLE_KEY`는 서버에서만 사용하며 클라이언트에 노출하지 않는다. 회원 탈퇴 외 일반 요청에는 사용하지 않는다.
- 입력 검증(Zod): 문자열 길이, 배열 크기, enum. `recipe_data`는 XSS 방지를 위해 렌더링 시 항상 텍스트로 이스케이프한다(`dangerouslySetInnerHTML` 금지).
- CSRF: SameSite=Lax 쿠키 + 상태 변경 API는 `POST/PATCH/DELETE`만 허용.
- 로그인/가입 엔드포인트 브루트포스 방지(IP/계정 기준 지연, CAPTCHA는 선택 확장).
- 1~2단계의 OpenRouter 호출은 로그인 여부와 무관하게 동작하되, 로그인 사용자는 일일 호출량 상한을 두어 키 남용을 방지한다(무료 모델 일일 한도 보호).

### 6.2 개인정보 보호
- **냉장고 원본 사진은 저장하지 않는다**(기본 정책). 스캔 히스토리도 재료 텍스트만 저장하며 옵트인이다.
- 알레르기/식단 정보는 민감 건강 정보에 준하여 취급: 접근은 본인만 가능, 로그/분석 도구에 원문을 기록하지 않는다.
- 개인정보 처리방침에 수집 항목(이메일, 닉네임, 식단·알레르기, 저장 레시피), 보관 기간, AI 처리(OpenRouter/모델 제공자에 재료 및 조건 텍스트와 이미지가 전달됨)를 명시한다.
- **회원 탈퇴 시 CASCADE 완전 삭제**: `auth.users` 삭제 → `profiles`, `saved_recipes`, `scan_histories` 연쇄 삭제. 소프트 삭제된 레시피는 7일 후 영구 삭제 배치.
- 데이터 내보내기(JSON 다운로드)는 확장 과제로 둔다.

### 6.3 비기능 요구사항

| 항목 | 요구 |
|---|---|
| 성능 | 저장 레시피 목록 API p95 300ms 이내(페이지당 12개, 인덱스 활용), 저장 API p95 500ms 이내 |
| 확장성 | 사용자당 500개 저장 기준 설계, 목록은 페이지네이션 필수 |
| 가용성 | 인증/DB 장애 시 1~2단계 Guest 기능은 계속 동작 (저장 기능만 비활성 안내) |
| 접근성 | 모달 포커스 트랩, 폼 레이블/오류 메시지 연결, 키보드 조작 |
| 감사 | `updated_at` 자동 갱신 트리거 |
| 국제화 | 1차 한국어 UI. 문자열은 i18n 키로 분리 설계 |

---

## 7. 화면 구성 (UI 명세)

| 화면 | 구성 |
|---|---|
| 글로벌 네비게이션 | 로고, 단계 링크(재료 인식/레시피), **내 레시피 북**, 프로필 아바타 메뉴(프로필, 로그아웃). 비로그인 시 "로그인" 버튼 |
| 로그인/회원가입 모달 | 탭(로그인/가입), 이메일/비밀번호 폼, (선택) 소셜 로그인 버튼, 비밀번호 재설정 링크, Pending Save Intent가 있으면 "로그인하면 레시피가 자동 저장돼요" 안내 |
| 프로필 온보딩 | 3단계 스텝 위저드(알레르기 → 비선호 재료 → 인분/선호 요리), 건너뛰기, 진행 표시 |
| 프로필 설정 (`/profile`) | 닉네임, 식단 유형, 알레르기/비선호 태그 입력, 선호 요리 멀티 선택, 기본 인분 스테퍼, 숙련도, 기본 양념 토글, 스캔 히스토리 옵트인, **계정 삭제**(위험 영역) |
| 내 레시피 북 (`/saved`) | 상단 검색창 + 필터 칩(즐겨찾기/종류/난이도/시간/태그) + 정렬 드롭다운, 레시피 카드 그리드(별점·즐겨찾기 하트), 빈 상태(첫 레시피 만들러 가기), 무한 스크롤 또는 더보기 |
| 저장 레시피 상세 (`/saved/[id]`) | 2단계 상세 레이아웃 재사용 + 즐겨찾기 토글, 별점 입력, 메모 에디터, 태그 편집, "요리했어요" 버튼(횟수/최근 일자 표시), 삭제 버튼, 생성 당시 재료·조건 요약 접이식 |
| 2단계 화면 변경점 | 저장 버튼 활성화(저장됨 상태 하트/체크 표시), 조건 폼의 **프로필 적용 배지**(알레르기 잠금 아이콘), "프로필 기본값으로 되돌리기" |
| 빈/오류 상태 | 401 시 로그인 모달, 네트워크 오류 재시도, 저장 한도 초과 안내 |

---

## 8. 수용 기준 및 E2E 테스트 시나리오

### 8.1 수용 기준 체크리스트
- [ ] 이메일로 가입/로그인/로그아웃/비밀번호 재설정이 동작하고, 가입 시 `profiles` 레코드가 자동 생성된다.
- [ ] 프로필(닉네임, 식단, 알레르기, 비선호 재료, 선호 요리, 인분, 숙련도, 양념)을 조회·수정할 수 있다.
- [ ] 레시피를 저장하면 `recipe_data`(`schemaVersion: 1`)와 메타 컬럼, 생성 컨텍스트가 함께 저장된다.
- [ ] 동일 레시피 중복 저장 시 409와 안내가 표시된다.
- [ ] 비로그인 저장 시도 → 로그인 후 자동 저장이 완료된다 (Pending Save Intent).
- [ ] `/saved`에서 검색/필터/정렬/페이지네이션이 동작하고 p95 300ms 이내 응답한다.
- [ ] 즐겨찾기, 메모, 별점(1~5), 태그, 요리 완료 기록, 삭제(Undo 포함)가 동작한다.
- [ ] 다른 사용자의 레시피/프로필에는 API와 DB 직접 접근 모두 불가능하다 (RLS 검증).
- [ ] 프로필 알레르기/비선호 재료/인분/선호 요리/숙련도/양념 설정이 2단계 조건 폼에 자동 반영되며, 알레르기는 오버라이드할 수 없다.
- [ ] 회원 탈퇴 시 모든 연관 데이터가 삭제되고 재로그인이 불가능하다.
- [ ] 냉장고 원본 이미지가 DB/스토리지 어디에도 저장되지 않는다.

### 8.2 E2E 테스트 시나리오 (1 → 2 → 3단계 통합)

| ID | 시나리오 | 기대 결과 |
|---|---|---|
| T3-01 | **전체 해피 패스**: 신규 사용자가 냉장고 사진 업로드 → 재료 검수·확정 → 조건 설정 → 레시피 3종 생성 → 저장 클릭 → 가입 → 온보딩 건너뛰기 | 가입 후 해당 레시피가 자동 저장되고 `/saved`에 표시 |
| T3-02 | 로그인 사용자가 프로필에 알레르기 "새우" 등록 후 레시피 생성 | 요청 `excludedIngredients`에 "새우" 포함, "프로필 알레르기 적용" 배지 표시, 결과에 새우 없음 |
| T3-03 | 알레르기 칩을 조건 폼에서 제거 시도 | 제거 불가(잠금), 프로필 수정 안내 |
| T3-04 | 비선호 재료를 1회성으로 해제하고 생성 | 해당 요청에만 반영, 프로필 값 불변 |
| T3-05 | 동일 레시피를 두 번 저장 | 두 번째는 409, "이미 저장됨" 안내, 레코드 1건 |
| T3-06 | 저장 레시피 30개 상태에서 "김치" 검색 + 즐겨찾기 필터 | 조건에 맞는 항목만 반환, 응답 p95 300ms 이내 |
| T3-07 | 별점 5, 메모 입력, 태그 추가, "요리했어요" 2회 클릭 | `rating=5`, 메모/태그 반영, `cook_count=2`, `last_cooked_at` 갱신 |
| T3-08 | 레시피 삭제 후 5초 이내 Undo | 레시피 복구 (`deleted_at` 해제) |
| T3-09 | 사용자 A의 토큰으로 사용자 B의 `/api/saved-recipes/:id` 요청 | 404(또는 403), 데이터 비노출 |
| T3-10 | Supabase 클라이언트로 타 사용자 `saved_recipes`를 직접 select | 0 rows (RLS) |
| T3-11 | 세션 만료 상태에서 저장 클릭 | 401 → 로그인 모달 → 재인증 후 저장 이어짐 |
| T3-12 | 회원 탈퇴 실행 | `auth.users`, `profiles`, `saved_recipes`, `scan_histories` 레코드 모두 삭제 |
| T3-13 | 저장 개수 500개 상태에서 추가 저장 | `403 SAVE_LIMIT_EXCEEDED` 안내 |
| T3-14 | 스캔 히스토리 옵트인 후 재료 확정 | `scan_histories`에 재료 텍스트만 저장, 이미지 데이터 없음, 21번째 저장 시 가장 오래된 항목 제거 |
| T3-15 | DB/Auth 장애 모킹 상태에서 1~2단계 사용 | Guest 기능 정상, 저장 버튼만 "일시적으로 저장 불가" 안내 |
