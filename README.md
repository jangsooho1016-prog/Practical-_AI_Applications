# Practical AI Applications

실습 및 프로젝트 결과물을 한곳에 모아 관리하는 저장소입니다.  
각 프로젝트는 `git subtree`로 통합되어 기존 커밋 기록을 보존하면서 폴더 형태로 바로 열람할 수 있습니다.

## 프로젝트 목록

| 폴더 | 프로젝트 | 설명 | 주요 기술 |
| --- | --- | --- | --- |
| [handwrite_use_haiku](./handwrite_use_haiku) | 손글씨 숫자 인식 | 캔버스에 마우스로 그린 손글씨 숫자를 머신러닝 모델로 실시간 인식하는 GUI 앱 | Python, Tkinter, scikit-learn, Pillow, NumPy |
| [quiz-game](./quiz-game) | 상식 퀴즈 게임 | 한국사·과학·지리·일반상식 4개 카테고리 40문제를 푸는 OMR 답안지 스타일 웹 퀴즈 게임 | React 19, TypeScript, Vite, Vitest, Playwright |
| [quiz-game-command-chaining](./quiz-game-command-chaining) | 상식 퀴즈 게임 (명령어 체이닝) | `quiz-game`에 Claude Code 커스텀 명령어 12개와 `&&` 명령어 체이닝으로 문제 추가·검증·통계·일일 업데이트·선생님 모드 보고서(HTML·CSV)를 자동화한 유지보수 실습판 | React 19, TypeScript, Vite, Vitest, Node.js, Claude Code Custom Commands |
| [todo-lite](./todo-lite) | Todo-Lite | 자연어 한 줄 입력으로 마감일·우선순위·태그를 정리하는 오프라인 우선 Windows 데스크톱 투두 앱 | Rust, Tauri 2, Svelte 5, SQLite |
| [fridge-recipe-ai](./fridge-recipe-ai) | FridgeChef AI | 냉장고 사진으로 식재료를 인식해 맞춤 레시피를 추천하고 사용자 프로필에 저장하는 3단계 AI 웹 앱 | Next.js 15, React 19, TypeScript, Tailwind CSS, OpenRouter API, SQLite, Vitest |
| [fridge-recipe-ai-optimized](./fridge-recipe-ai-optimized) | FridgeChef AI (최적화판) | `fridge-recipe-ai`를 코드 리뷰 → 버그·성능 수정 → UX 개선 순으로 다듬은 버전 (보안 강화, AI 응답 55초 데드라인, 에러 안내·접근성 개선) | Next.js 15, React 19, TypeScript, Tailwind CSS, OpenRouter API, SQLite, Vitest |
| [ai-agent-dev-team](./ai-agent-dev-team) | AI 에이전트 개발팀 | Claude Code 서브에이전트 5인(PM·백엔드·프런트엔드·QA·AI 통합) 팀이 협업해 만든 AI 공감 다이어리와 PDF 요약 AI 단일 파일 웹 앱 | HTML/CSS/JavaScript, pdf.js, OpenRouter API, Claude Code Subagents |

## 저장소 구조

```text
Practical-_AI_Applications/
├── README.md
├── handwrite_use_haiku/   # 손글씨 숫자 인식 GUI 앱
├── quiz-game/             # 상식 퀴즈 웹 게임
├── quiz-game-command-chaining/  # 위 게임 + 커스텀 명령어 · 명령어 체이닝 유지보수 실습
├── todo-lite/             # 자연어 입력 Windows 데스크톱 투두 앱
├── fridge-recipe-ai/      # 냉장고 사진 재료 인식 · 레시피 추천 웹 앱
├── fridge-recipe-ai-optimized/  # 위 앱의 리뷰 · 성능 최적화 · UX 개선판
└── ai-agent-dev-team/      # 서브에이전트 팀이 만든 AI 공감 다이어리 · PDF 요약 AI
```

각 프로젝트의 상세 기능과 실행 방법은 해당 폴더 안의 파일 및 `README.md`를 참고하세요.
