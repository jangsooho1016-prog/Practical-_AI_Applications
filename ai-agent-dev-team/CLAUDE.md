# CLAUDE.md

Study-05 실습: Claude Code 서브에이전트로 구성한 "AI 개발팀"으로 웹 앱을 만든다.

## 구조
- `.claude/agents/` — 프로젝트 서브에이전트 5종 (model: sonnet, 모든 도구 허용)
  - `product-manager-prd` (PRD 작성·일정 관리), `backend-developer`, `frontend-developer`,
    `qa-engineer`, `ai-integration-specialist`
- `index.html` — AI 공감 다이어리 (단일 파일)
- `index_pdf.html` — PDF 요약 AI (단일 파일)
- `.env` — `OPENROUTER_API_KEY` (커밋 금지, 값 출력 금지)

## 규칙
- 결과물은 빌드 없는 단일 HTML 파일(인라인 CSS/JS).
- LLM 호출은 OpenRouter. 교재의 DeepSeek V3.1 `:free` 모델은 폐지되어
  `google/gemma-4-31b-it:free`(기본) / `google/gemma-4-26b-a4b-it:free`(폴백) 사용.
- `file://`로 열면 `.env`를 fetch할 수 없으므로, 앱에서 `.env` 파일 선택 또는 키 입력으로 대체.
  `python -m http.server` 로 띄우면 `.env` 자동 로드.
- UI 문구는 한국어.
