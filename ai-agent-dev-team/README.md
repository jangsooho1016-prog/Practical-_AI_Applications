# AI 에이전트 개발팀 (AI 공감 다이어리 · PDF 요약 AI)

Claude Code의 서브에이전트로 **제품 기획 관리자 · 백엔드 · 프런트엔드 · 품질 보증(QA) · AI 통합 전문가** 5인 "AI 개발팀"을 구성하고, 이 팀이 협업해 두 개의 웹 애플리케이션을 완성한 실습 결과물입니다.
두 앱 모두 빌드 과정 없이 브라우저에서 바로 여는 **단일 HTML 파일**이며, OpenRouter API의 무료 모델로 감정 분석과 문서 요약을 수행합니다.

<p>
  <img src="docs/images/diary.png" alt="AI 공감 다이어리 화면: 날짜 배지, 줄노트 스타일 입력 카드와 감정 분석하기 버튼, 나의 감정 일기 목록" width="560" />
</p>

## 주요 기능

- **서브에이전트 5종 (`.claude/agents/`)**: 프로젝트 범위(Project), Sonnet 모델, 모든 도구 권한으로 설정한 전문가 에이전트입니다. `product-manager-prd`(PRD 작성·일정 관리), `backend-developer`(API 연동·핵심 로직), `frontend-developer`(UI), `qa-engineer`(테스트·버그 수정), `ai-integration-specialist`(모델 선택·프롬프트·청킹 설계)로 구성됩니다.
- **AI 공감 다이어리 (`index.html`)**: 오늘 있었던 일을 한 줄(최대 500자)로 쓰면 AI가 감정(이모지 · 감정 단어 · 강도 1~5)을 분석하고 2~4문장의 공감·위로 메시지를 돌려줍니다. 기록은 `localStorage`에 저장되어 날짜별로 묶어 시간 순서대로 보여 주며, 최신순/오래된순 정렬, 개별·전체 삭제를 지원합니다. 백엔드 → 프런트엔드 → QA 에이전트 순서로 제작했습니다.
- **PDF 요약 AI (`index_pdf.html`)**: PDF를 드래그앤드롭하면 브라우저에서 pdf.js로 텍스트를 추출하고 **일반 요약 · 간단 요약 · 핵심 키워드 · 구조화 정리 · 분석** 5가지 모드로 요약합니다. 모드별 결과를 탭으로 비교하고 [복사], [.md 다운로드]할 수 있습니다. PM이 작성한 PRD를 바탕으로 5개 에이전트를 모두 투입해 제작했습니다.
- **긴 문서 map-reduce 요약**: 12,000자 이하는 한 번에, 그보다 길면 약 8,000자 구간(200자 겹침)으로 나눠 동시 2개씩 요약한 뒤 종합합니다. 실패한 구간은 1회 재시도 후 경고와 함께 제외하고, 30만 자를 넘으면 사용자 확인 후 앞부분만 사용합니다.
- **무료 모델 폴백 체인**: `google/gemma-4-31b-it:free` → `google/gemma-4-26b-a4b-it:free` → `meta/muse-ember-1.1:free` → `nvidia/nemotron-3.5-lightning:free` 순으로 `429`/`5xx`/타임아웃/빈 응답 시 다음 모델로 전환합니다. 추론 모델 지연을 줄이기 위해 `reasoning: { effort: 'low', exclude: true }`를 보냅니다. `401`/`403`은 즉시 중단하고 키 설정 패널을 엽니다.
- **API 키 처리**: `http://`로 열면 프로젝트 폴더의 `.env`에서 `OPENROUTER_API_KEY`를 자동으로 읽습니다. 더블클릭(`file://`)으로 열면 `.env` 파일 선택 또는 키 붙여넣기로 설정하고, 이 경우에만 `localStorage`에 저장합니다. 키 값은 화면·콘솔에 표시하지 않습니다.
- **안정성과 보안**: 사용자 입력과 AI 응답은 `innerHTML` 없이 `textContent`·`createElement`로만 렌더링해 XSS를 막습니다. 스캔 PDF(텍스트 레이어 없음), 암호 PDF, 손상 파일, 0바이트 파일, 손상된 `localStorage`, 요청 취소·재시도를 각각 한국어 안내로 처리합니다.

<p>
  <img src="docs/images/pdf-summary.png" alt="PDF 요약 AI 화면: 키 연결됨 배지, PDF 드래그앤드롭 영역, 일반·간단·핵심 키워드·구조화 정리·분석 모드 카드와 요약 생성하기 버튼" width="560" />
</p>

## 기술 스택

| 구분 | 사용한 것 |
| --- | --- |
| 화면 | HTML · CSS · Vanilla JavaScript (단일 파일, 빌드 없음) |
| PDF 텍스트 추출 | [pdf.js](https://mozilla.github.io/pdf.js/) 3.11.174 (jsDelivr CDN, `file://`에서는 Blob 워커 폴백) |
| AI 게이트웨이 | [OpenRouter API](https://openrouter.ai/) (Gemma 4 · Muse Ember · Nemotron 무료 모델) |
| 저장 | 브라우저 `localStorage` |
| 개발 방식 | [Claude Code](https://claude.com/claude-code) 서브에이전트 5종 협업 |

## 설치 및 시작

### 1. 준비물

- 최신 브라우저 (Chrome, Edge 등)
- [OpenRouter](https://openrouter.ai/) API 키
- (선택) Python 3 — `.env` 자동 로드용 로컬 서버

### 2. 환경변수 설정

`.env.example`을 복사해 `.env`를 만들고 키를 입력합니다. `.env`는 `.gitignore`에 포함되어 커밋되지 않습니다.

```bash
cp .env.example .env
# OPENROUTER_API_KEY=sk-or-...
```

### 3. 실행

```bash
python -m http.server 8000
```

브라우저에서 `http://localhost:8000/index.html`(AI 공감 다이어리) 또는 `http://localhost:8000/index_pdf.html`(PDF 요약 AI)을 엽니다. 이 방식이면 `.env`의 키를 자동으로 불러옵니다.

HTML 파일을 더블클릭해 열어도 됩니다. 이때는 처음 한 번 키 설정 패널에서 `.env` 파일을 선택하거나(파일 형식 "모든 파일") 키를 붙여 넣으세요.

> 브라우저에서 API를 직접 호출하는 구조이므로 키가 브라우저에 노출됩니다. 개인 로컬 환경에서만 사용하고, 서버에 그대로 배포하지 마세요.

## 사용법

### AI 공감 다이어리 (`index.html`)

1. "오늘 하루는 어땠나요?" 칸에 한 줄을 씁니다. 예: `오늘 발표를 무사히 끝내서 뿌듯했다`
2. [감정 분석하기] 또는 `Ctrl + Enter`를 누릅니다.
3. 감정 이모지 · 감정 단어 · 강도(하트 5개) · 공감 메시지가 표시되고, 아래 "나의 감정 일기"에 시간 순서대로 저장됩니다.

### PDF 요약 AI (`index_pdf.html`)

1. PDF를 끌어다 놓거나 클릭해 선택합니다. 파일명 · 쪽수 · 글자 수가 표시됩니다.
2. 요약 방식(일반 요약 / 간단 요약 / 핵심 키워드 / 구조화 정리 / 분석)을 고릅니다.
3. [요약 생성하기]를 누르면 추출 → 분석 → 종합 단계 진행률과 경과 시간이 표시되며, 언제든 [취소]할 수 있습니다.
4. 결과를 [복사]하거나 [.md 다운로드]합니다. 다른 모드로 다시 생성하면 탭으로 결과를 비교할 수 있습니다.

테스트용 PDF는 교재 자료실 [taehojo/vibecoding](https://github.com/taehojo/vibecoding)의 `입력예제/한글맞춤법.pdf`를 사용했습니다.

## 검증 결과

- **AI 공감 다이어리**: 실제 API 호출로 "발표를 끝내서 뿌듯했다 → 😌 뿌듯함", "강아지가 아파서 슬프다 → 😢 슬픔", "버스가 지나가서 짜증났다 → 😤 짜증"을 확인했습니다. QA 에이전트가 입력 검증, `401`/`429`/`500`/타임아웃/네트워크 오류, 손상된 저장소, XSS 등 시나리오를 테스트하고 버그 4건을 수정했습니다.
- **PDF 요약 AI**: `한글맞춤법.pdf`(2쪽, 3,451자)로 일반 요약 · 간단 요약 · 핵심 키워드를 실제 호출해 원문에 없는 규칙을 만들어 내지 않는 것을 확인했습니다. QA 에이전트가 21개 시나리오(map-reduce, 취소, 재시도, 스캔·암호 PDF, XSS, 320px 모바일 레이아웃 등)를 통과시키고 버그 2건을 수정했습니다.

## 폴더 구조

```text
.claude/agents/
├── product-manager-prd.md        제품 기획 관리자 (PRD 작성 · 일정 관리)
├── backend-developer.md          백엔드 개발자 (API 연동 · 핵심 로직)
├── frontend-developer.md         프런트엔드 개발자 (UI)
├── qa-engineer.md                품질 보증 엔지니어 (테스트 · 버그 수정)
└── ai-integration-specialist.md  AI 통합 전문가 (모델 · 프롬프트 · 청킹)
docs/images/                      README 화면 스크린샷
index.html                        AI 공감 다이어리 (단일 파일)
index_pdf.html                    PDF 요약 AI (단일 파일)
PRD_PDF_Summary_App.md            PDF 요약 AI 기획서 (PM 에이전트 작성)
CLAUDE.md                         Claude Code 프로젝트 안내
.env.example                      환경변수 예시
```

## 참고 사항

- 교재의 DeepSeek V3.1 무료 모델(`:free`)이 OpenRouter에서 종료되어 Gemma 4 계열 무료 모델과 폴백 체인으로 대체했습니다.
- 무료 모델은 공용 할당량이 자주 소진되어(`429`) 응답이 수 초에서 수십 초까지 걸릴 수 있습니다.
- 일반 요약은 짧은 문서에서 원문 대비 길게 나오는 경향이 있습니다. OCR은 지원하지 않습니다.

## 라이선스

[MIT License](LICENSE) © 2026 jangsooho1016-prog

누구나 이 코드를 쓰고, 고치고, 배포할 수 있습니다. 다만 저작권 표시와 라이선스 문구를 함께 남겨야 합니다.
