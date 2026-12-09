# 상식 퀴즈 — 명령어 체이닝을 통한 유지보수

> 이 폴더는 [`quiz-game`](../quiz-game)에 **Claude Code 커스텀 명령어와 명령어 체이닝으로 유지보수 워크플로**를 더한 버전입니다 (인공지능활용실습 9주차 「명령어 체이닝을 통한 유지보수 전략」 실습).
>
> - **커스텀 명령어 12개 (`.claude/commands/`)**: 문제 추가·검증·통계·순위 관리(`/quiz-add`, `/quiz-check`, `/quiz-stats`, `/quiz-leaderboard`), 일일 업데이트 통합 명령어(`/quiz-daily`), 선생님 모드(`/teacher-dashboard` 외 6개)
> - **명령어 체이닝**: `/quiz-add 한국사 상급 && /quiz-check && /quiz-stats`처럼 `&&`로 연결하면 앞 단계가 성공했을 때만 다음 명령어를 실행하고, 실패하면 즉시 멈춰 보고합니다
> - **할루시네이션 방지**: 개수·분포·중복 후보·등급·순위는 스크립트(`scripts/quiz-tools.mjs`, `scripts/teacher.mjs`)가 계산하고 Claude는 해석만 합니다. 순위는 앱의 `src/game/ranking.ts`를 그대로 불러 씁니다
> - **유지보수 실습**: `/create-report`의 등급을 절대평가 → 상대평가로 바꿀 때 `.md` 파일 하나만 수정, `/export-report`(CSV 내보내기)를 추가해 `/teacher-dashboard`에 연결
> - 문제 은행은 카테고리당 10문제 **이상**을 허용합니다 (판마다 10문제씩 무작위 출제, 게임 규칙은 그대로). 테스트: 13개 파일 164개 통과

한국사·과학·지리·일반상식 4개 카테고리 40문제를 4지선다로 푸는 웹 퀴즈 게임입니다.
답을 고르면 바로 정답과 해설을 보여 주고, 빨리 맞힐수록 보너스 점수를 받으며, 기록을 닉네임과 함께 랭킹에 남깁니다.
시험 답안지(OMR 카드)를 본뜬 화면으로, 모바일과 다크 모드를 지원합니다.

<p>
  <img src="docs/images/quiz.png" alt="퀴즈 화면: 정답을 고르자 보기가 초록색으로 바뀌고 +15점과 해설이 나온다" width="560" />
  <img src="docs/images/mobile-dark.png" alt="모바일 다크 모드 퀴즈 화면: 오답과 정답 보기가 표시된다" width="200" />
</p>

## 명령어 체이닝 실습

### 커스텀 명령어

Claude Code를 이 폴더에서 실행하면(`claude`) 아래 명령어를 쓸 수 있습니다. 새 명령어 파일을 추가·수정한 뒤에는 Claude Code를 다시 시작해야 `/help`에 나타납니다.

| 명령어 | 하는 일 |
| --- | --- |
| `/quiz-add <카테고리> <초급\|중급\|상급> [개수]` | 사실이 확실한 문제만 만들어 추가 (중복 체크 → 백업 → 추가 → 형식 검증, 실패하면 복원) 하고 검수표에 기록 |
| `/quiz-check [카테고리]` | 구조 검증(스크립트·테스트) + 정답 정확성·유일성·해설 일치 검토, 난이도 제안. 파일은 고치지 않음 |
| `/quiz-stats` | 카테고리·난이도 분포, 정답 번호·보기 길이 편향, 다음에 추가할 곳 제안 |
| `/quiz-leaderboard [기록 JSON]` | 순위 규칙과 테스트 점검, 브라우저에서 내보낸 기록으로 순위표 계산 |
| `/quiz-daily [문제 수]` | 일일 업데이트 7단계: 구조 파악 → 분포 확인 → 부족한 곳 파악 → 중복 체크 → 추가·형식 검증 → 백업 → 상세 보고 |
| `/teacher-data [new]` | 선생님 모드용 가상 학생 데이터 준비 (20명, 4개 반, `GameRecord` 형식) |
| `/grade-analyzer` | 반별·카테고리별 성적 분석, 성적이 떨어지는 학생 |
| `/student-compare [학생 학생]` | 반끼리 또는 두 학생 비교 |
| `/teacher-leaderboard [카테고리]` | 앱과 같은 규칙의 우수 학생 순위 |
| `/create-report` | 종합 보고서 HTML 생성 (상위 20% A, 40% B, 70% C, 나머지 D 상대평가) |
| `/export-report` | 보고서 HTML을 CSV 두 개(학생별 상세, 요약)로 내보내기 |
| `/teacher-dashboard [new]` | 위 6개 선생님 명령어를 순서대로 실행하는 통합 명령어 |

모든 명령어는 인자에 `&&`로 다음 명령어를 이어 붙일 수 있습니다. Claude Code는 `&&` 뒤까지 첫 명령어의 인자로 넘기므로, 각 명령어 파일에 "성공하면 다음 명령어 파일을 읽어 실행하고, 실패하면 멈춘다"는 규칙을 적어 두었습니다.

```text
/quiz-add 한국사 상급 && /quiz-check && /quiz-stats
/quiz-daily 3
/teacher-dashboard
```

### 선생님 모드 결과

<p>
  <img src="docs/images/teacher-report.png" alt="퀴즈 성적 종합 보고서: 총 학생 20명, 전체 평균 72.4점, 최고 86.9점, 최저 55.6점, 상위 5명 A 등급, 카테고리별 정답률, 반별 평균, 등급 분포 A 25% B 20% C 25% D 30%" width="560" />
</p>

`/teacher-dashboard`로 만든 결과물이 [`teacher/`](teacher)에 있습니다. 학생 데이터는 **실습용 가상 데이터**(시드 20260831)입니다. 실제 플레이 기록은 브라우저마다 `localStorage`에만 있어 한곳에 모을 수 없기 때문입니다.

| 파일 | 내용 |
| --- | --- |
| [`teacher/student_data.json`](teacher/student_data.json) | 가상 학생 20명, 게임 기록 150개 |
| [`teacher/teacher_report_2026-12-10.html`](teacher/teacher_report_2026-12-10.html) | 종합 보고서 (요약 카드, 우수 학생, 카테고리·반별 통계, 등급 분포, 교육 제안, 전체 학생 표) |
| [`teacher/report_detailed_2026-12-10.csv`](teacher/report_detailed_2026-12-10.csv) | 학생별 순위·평균 점수·응시 횟수·약점 카테고리·등급 |
| [`teacher/report_summary_2026-12-10.csv`](teacher/report_summary_2026-12-10.csv) | 등급 기준, 전체·카테고리·반별 통계, 등급 분포 |

처음 만든 `/create-report`는 평균 점수 절대평가(90/80/70점)여서 **A 0명, B 5명, C 10명, D 5명**으로 상위권이 모두 B에 몰렸습니다. `create-report.md`의 등급 기준만 상대평가로 고친 뒤에는 **A 5명, B 4명, C 5명, D 6명**이 됩니다 (80점 동점자 2명이 함께 A).

### 보조 스크립트

```bash
node scripts/quiz-tools.mjs check        # 형식·중복·편향 점검 (오류면 종료 코드 1)
node scripts/quiz-tools.mjs stats        # 카테고리·난이도·정답 위치 분포
node scripts/quiz-tools.mjs similar "<문제>" "<정답>"   # 추가 전 비슷한 문제 후보
node scripts/quiz-tools.mjs backup | restore <파일>     # backups/에 백업·복원

node scripts/teacher.mjs generate | analyze | compare | leaderboard [카테고리]
node scripts/teacher.mjs report --grading relative --cut A:20,B:40,C:70
node scripts/teacher.mjs export
```

`scripts/teacher.mjs leaderboard`는 `src/game/ranking.ts`를 직접 불러오므로 Node.js 22.18 이상이 필요합니다.

## 주요 기능

- **40문제 전체 도전**: 한국사 → 과학 → 지리 → 일반상식 순서로 10문제씩 나옵니다. 카테고리 안의 문제 순서와 보기 순서는 매번 무작위입니다.
- **즉시 피드백**: 보기를 누르면 바로 답이 확정되고, 정답·오답을 색과 ✓/✗ 기호로 보여 준 뒤 해설을 띄웁니다.
- **15초 제한과 빠른 정답 보너스**: 정답은 10점이고, 남은 시간 3초마다 1점(최대 5점)을 더 받습니다. 시간이 지나면 오답 처리되며 만점은 600점입니다.
- **카테고리 연습**: 한 카테고리 10문제만 풀 수 있습니다. 랭킹에는 남지 않고, 제한 시간 없이 풀 수도 있습니다.
- **결과와 오답 다시 보기**: 총점과 내역, 정답 수, 소요 시간, 카테고리별 정답 수, 이번 기록의 순위를 보여 주고 틀린 문제를 해설과 함께 다시 볼 수 있습니다.
- **랭킹**: 상위 10위를 보여 주며 닉네임마다 가장 좋은 기록 하나만 올라갑니다. 카테고리별 최고 기록 탭도 있습니다.
- **통계**: 완주율, 재도전율, 문제별 정답률을 보여 주고 너무 어렵거나 쉬운 문제를 표시합니다.
- **문제 교체**: 문제는 JSON 파일 하나에 있어 코드를 고치거나 다시 빌드하지 않고 바꿀 수 있습니다.
- **접근성**: 키보드 1~4로 보기를 고를 수 있고, 웹 접근성 기준(WCAG 2.2 AA) 자동 점검을 통과합니다. 효과음은 끌 수 있습니다.

<img src="docs/images/result.png" alt="결과 화면: 480점 / 600점, 정답 32/40, 카테고리별 정답 수, 다시 하기·랭킹 보기·틀린 문제 다시 보기 버튼" width="560" />

## 기술 스택

| 구분 | 사용한 것 |
| --- | --- |
| 화면 | [React](https://react.dev/) 19, TypeScript 7 |
| 빌드·개발 서버 | [Vite](https://vite.dev/) 8 |
| 스타일 | 일반 CSS(색 토큰으로 라이트·다크 모드), 웹폰트 Noto Serif KR |
| 효과음 | Web Audio API(소리 파일 없이 브라우저에서 합성) |
| 저장 | 브라우저 `localStorage` (서버 없음) |
| 테스트 | [Vitest](https://vitest.dev/) 5, Testing Library, jsdom |
| 브라우저 점검 | [Playwright](https://playwright.dev/), axe-core(접근성) |
| 코드 검사 | [oxlint](https://oxc.rs/) |

외부 상태 관리 라이브러리나 라우터는 쓰지 않습니다. 게임 규칙은 모두 React와 무관한 순수 함수(`src/game`)에 있습니다.

## 설치 및 시작

[Node.js](https://nodejs.org/) 22.12 이상이 설치되어 있다면 아래 세 줄로 바로 실행할 수 있습니다.

```bash
git clone https://github.com/jangsooho1016-prog/Practical-_AI_Applications.git
cd Practical-_AI_Applications/quiz-game-command-chaining
npm install && npm run dev
```

브라우저에서 <http://localhost:5173> 을 열면 시작 화면이 나옵니다.

## 설치 방법

### 1. 준비물

- **Node.js 22.12 이상** (npm 포함). 버전은 `node -v`로 확인합니다.
- **Git**
- 브라우저 점검(`npm run test:e2e`)까지 돌리려면 **Google Chrome**

### 2. 내려받기와 의존성 설치

```bash
git clone https://github.com/jangsooho1016-prog/Practical-_AI_Applications.git
cd Practical-_AI_Applications/quiz-game-command-chaining
npm install
```

### 3. 실행

```bash
npm run dev       # 개발 서버 (http://localhost:5173)
```

### 4. 배포용 빌드

```bash
npm run build        # 타입 검사 후 dist/ 폴더에 결과물 생성
npm run preview      # 빌드 결과를 로컬에서 미리 보기
npm run build:pages  # GitHub Pages용 (주소가 /quiz-game/ 로 시작하도록 빌드)
```

`dist/` 폴더는 정적 파일뿐이라 GitHub Pages, Netlify, Vercel 같은 정적 호스팅에 그대로 올릴 수 있습니다.
GitHub Pages처럼 하위 경로(`https://jangsooho1016-prog.github.io/quiz-game/`)에 올릴 때는 `npm run build:pages`로 빌드하세요. 파일 주소가 `/quiz-game/` 아래로 맞춰집니다.

### 5. 테스트

| 명령 | 하는 일 |
| --- | --- |
| `npm run test` | 단위·화면 테스트 (Vitest) |
| `npx vitest run src/game/ranking.test.ts -t "점수가 같으면"` | 파일 하나, 테스트 하나만 실행 |
| `npm run test:e2e` | 실제 브라우저 점검 (Playwright): 한 판 플레이, 시간 초과, 접근성, 360px 모바일 배치 |
| `npm run lint` | 코드 검사 (oxlint) |

`npm run test:e2e`는 설치된 Google Chrome을 씁니다. Chrome이 없으면 `npx playwright install chromium`으로 내려받은 뒤 `PW_CHANNEL=chromium npm run test:e2e`로 실행하세요.

## 사용법

### 게임하기

1. 시작 화면에서 **닉네임**(2~10자, 띄어쓰기 없이)을 입력합니다.
2. **게임 방식**을 고릅니다.
   - **전체 도전**: 40문제, 끝까지 풀면 랭킹에 기록됩니다.
   - **카테고리 연습**: 카테고리 하나를 골라 10문제를 풉니다. "제한 시간 없이 풀기"를 켤 수 있습니다(보너스 없음).
3. **시작하기**를 누르고 보기를 클릭하거나 키보드 **1~4**를 누릅니다. 답은 누르는 즉시 확정되어 바꿀 수 없습니다.
4. 정답과 해설을 확인한 뒤 **다음**을 누릅니다. 마지막 문제 뒤에는 **결과 보기**가 나옵니다.
5. 결과 화면에서 **틀린 문제 다시 보기**, **다시 하기**, **랭킹 보기**를 고를 수 있습니다.
6. 랭킹 화면의 탭으로 카테고리별 최고 기록을, **통계 보기**로 완주율·재도전율·문제별 정답률을 볼 수 있습니다.

점수가 같으면 더 빨리 끝낸 사람이, 시간도 같으면 먼저 기록한 사람이 높은 순위가 됩니다.
상단의 **효과음** 버튼으로 소리를 켜고 끌 수 있으며 설정은 기억됩니다.

### 문제 바꾸기

문제는 [`public/questions.json`](public/questions.json)에 있고 앱이 시작할 때 불러옵니다.
배포된 사이트에서도 `dist/questions.json`만 바꾸면 다시 빌드하지 않아도 문제가 바뀝니다.

```json
{
  "id": 1,
  "category": "한국사",
  "content": "훈민정음을 창제한 조선의 왕은?",
  "options": ["세종", "태종", "세조", "성종"],
  "answer": 1,
  "explanation": "세종은 1443년 훈민정음을 창제하고 1446년에 반포했다."
}
```

- `category`는 `한국사`, `과학`, `지리`, `일반상식` 중 하나이고, `answer`는 정답 보기 번호(1~4)입니다.
- 카테고리마다 10문제 이상 있어야 합니다. 10문제보다 많으면 판마다 무작위로 10문제를 뽑습니다.
- 형식이 틀리면 시작 화면에 몇 번 항목이 왜 틀렸는지 표시되고 게임을 시작할 수 없습니다.
- 지운 문제의 `id`를 다른 문제에 다시 쓰지 마세요. 예전 판의 답안 기록이 그 `id`를 가리킵니다.
- 문제를 고친 뒤에는 `npm run test`로 형식을 확인하고, [`docs/question-review.md`](docs/question-review.md)로 두 사람이 교차 검수합니다.

### 저장 데이터

서버 없이 브라우저 `localStorage`에만 저장하므로 랭킹과 통계는 브라우저마다 따로입니다.
기록을 지우려면 브라우저 개발자 도구에서 이 사이트의 저장소를 비우세요.

| 키 | 내용 |
| --- | --- |
| `quiz-game/v2/records` | 끝낸 전체 도전 기록 (랭킹) |
| `quiz-game/v2/answer-logs` | 기록별 문제 답안 (오답 다시 보기, 점수 검증) |
| `quiz-game/v2/plays` | 시작·종료·다시 하기 기록 (통계) |
| `quiz-game/sound` | 효과음 켜기/끄기 |

### 폴더 구조

```
.claude/commands/       커스텀 명령어 (명령어 하나에 .md 파일 하나)
scripts/                명령어가 쓰는 점검·통계·선생님 모드 스크립트
teacher/                선생님 모드 데이터와 보고서·CSV 결과물
public/questions.json   문제 은행 (실행 중에 불러옴)
src/game/               게임 규칙 순수 함수: 출제, 채점, 보너스, 순위, 진행 상태, 통계
src/storage/            저장소 인터페이스와 localStorage 구현
src/data/               문제 파일 불러오기와 형식 검사
src/screens/            화면 (시작, 퀴즈, 결과, 오답, 랭킹, 통계)
src/components/         공용 화면 조각
src/sound/              효과음과 설정
e2e/                    Playwright 브라우저 점검
docs/                   기획서(PRD), 남은 일 체크리스트, 문제 검수표
```

기획서는 [`docs/prd.md`](docs/prd.md), 결정 사항과 남은 일은 [`docs/remaining-checklist.txt`](docs/remaining-checklist.txt)에 있습니다.

## 라이선스

[MIT License](LICENSE) © 2026 jangsooho1016-prog

누구나 이 코드를 쓰고, 고치고, 배포할 수 있습니다. 다만 저작권 표시와 라이선스 문구를 함께 남겨야 합니다.
