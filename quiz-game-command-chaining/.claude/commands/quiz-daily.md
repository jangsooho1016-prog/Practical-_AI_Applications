---
description: 일일 업데이트 - 구조 파악, 분포 확인, 부족한 곳 문제 추가, 검증, 백업, 보고를 한 번에 합니다
argument-hint: "[추가할 문제 수, 기본 2] [&& /다음-명령어 ...]"
---

# /quiz-daily — 일일 업데이트 통합 명령어

인자: `$ARGUMENTS`

아래 7단계를 **순서대로** 실행한다. 단계마다 "검증" 조건을 확인하고, 하나라도 실패하면 **즉시 멈추고** 다음을 보고한다: 실패한 단계, 오류 내용(명령 출력 그대로), 이미 바뀐 파일, 되돌렸는지 여부. 뒤 단계는 실행하지 않는다.

- 첫 `&&` 앞부분이 이 명령어의 인자다: 추가할 문제 수 (1~5, 기본 2).
- `&&` 뒤에 명령어가 있으면 7단계까지 성공한 뒤 `.claude/commands/<이름>.md`를 읽고 이어서 실행한다.
- 시작할 때 `git status --short`로 작업 트리 상태를 기록해 둔다 (보고에 씀).

## 1단계. 퀴즈 파일 구조 읽고 이해하기

- `public/questions.json`, `src/game/types.ts`(`Question`, `CATEGORIES`), `src/data/questions.ts`(`parseQuestions` 규칙), `README.md`의 "문제 바꾸기"를 읽는다.
- 검증: 파일이 JSON 배열로 읽히고, 필드가 `id, category, content, options(4개), answer(1~4), explanation, difficulty(선택)`인지 확인. 다르면 실패.

## 2단계. 현재 문제 개수와 분포 확인

- `node scripts/quiz-tools.mjs stats` 실행. 출력을 그대로 보관한다 (7단계에서 "전" 값으로 씀).
- 검증: 명령이 0으로 끝나야 한다.

## 3단계. 카테고리별 부족한 부분 파악

- 2단계 출력으로 추가할 곳을 정한다. 우선순위: ① 문제 수가 가장 적은 카테고리 ② 그 안에서 개수가 가장 적은 난이도 (미지정 제외, 쉬움/보통/어려움 중) ③ 동률이면 `CATEGORIES` 순서.
- 문제를 여러 개 추가하면 한 문제를 넣을 때마다 다시 계산한 것처럼 골고루 나눈다.
- 결과를 "카테고리 / 난이도 / 개수" 표로 정리한다.

## 4단계. 새 문제 추가 전 중복 체크

- 3단계 계획대로 문제 초안을 만든다. 규칙은 `.claude/commands/quiz-add.md`의 "2. 문제 만들기"를 그대로 따른다 (사실이 확실하고 정답이 하나뿐인 것만, 오답 보기 형식 맞추기, 해설에 정답 문구 포함, 정답 번호는 분포가 적은 번호).
- 초안마다 `node scripts/quiz-tools.mjs similar "<본문>" "<정답>"`을 실행한다. 종료 코드 1이거나, 출력된 후보 중 같은 것을 묻는 문제가 있으면 그 초안을 버리고 새로 만든다. 세 번 다시 만들어도 중복이면 실패.
- 같은 날 추가하는 초안끼리도 서로 겹치지 않게 한다.

## 5단계. 문제 추가 후 형식 검증

- 추가하기 **전에** `node scripts/quiz-tools.mjs backup before-daily`로 원본을 백업하고 백업 파일 이름을 기억한다.
- `public/questions.json` 끝에 추가한다 (id = 기존 최대 id + 1부터, `difficulty` 포함, 기존 문제는 그대로).
- 검증: `node scripts/quiz-tools.mjs check`와 `npx vitest run src/data/questions.test.ts`가 모두 통과해야 한다. 실패하면 `node scripts/quiz-tools.mjs restore <백업 파일>`로 되돌리고 실패로 멈춘다.
- `docs/question-review.md` 표에 새 문제 행을 추가한다 (메모: `AI 추가 (YYYY-MM-DD, /quiz-daily, 난이도 N), 교차 검수 필요`).

## 6단계. 전체 데이터 백업

- `node scripts/quiz-tools.mjs backup daily`로 업데이트가 끝난 문제 은행을 백업한다.
- `backups/` 안의 백업 파일 개수를 센다. 30개를 넘으면 오래된 것을 지우지 말고 보고서에 "정리 권장"이라고만 쓴다.
- 검증: 새 백업 파일이 생겼고 JSON으로 읽힌다.

## 7단계. 실행 결과 상세 보고

`node scripts/quiz-tools.mjs stats`를 다시 실행해 "후" 값으로 쓴다. 숫자는 스크립트 출력에서만 가져온다.

```
## /quiz-daily 결과 (YYYY-MM-DD)
| 단계 | 결과 | 비고 |
| 1 구조 파악 | ✅ | ... |
... (7단계까지)

### 추가한 문제
| id | 카테고리 | 난이도 | 문제 | 정답 | 확인 방법 |

### 변화
| 카테고리 | 전 | 후 |   (난이도 분포도)

### 백업
- 추가 전: backups/...
- 추가 후: backups/...

### 바뀐 파일
public/questions.json, docs/question-review.md, backups/...

### 다음 할 일
- 새 문제는 사람 2명이 교차 검수 (docs/question-review.md)
- npm run dev로 실행해서 새 문제가 나오는지 확인 (카테고리 연습 모드로 해당 카테고리를 고르면 확인이 빠름)
```
