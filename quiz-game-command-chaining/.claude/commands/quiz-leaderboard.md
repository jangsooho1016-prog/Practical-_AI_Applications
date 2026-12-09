---
description: 퀴즈 게임의 순위 시스템을 관리합니다
argument-hint: "[기록 JSON 파일 경로] [&& /다음-명령어 ...]"
---

# /quiz-leaderboard — 순위 시스템 점검과 순위표

인자: `$ARGUMENTS`

## 0. 인자와 체이닝

- 첫 `&&` 앞부분이 이 명령어의 인자다. 기록 파일 경로(선택)를 받는다.
- `&&` 뒤에 명령어가 있으면 이 명령어가 성공한 뒤 `.claude/commands/<이름>.md`를 읽고 이어서 실행한다. 실패하면 멈춘다.

## 1. 순위 규칙 확인

- 순위 규칙의 유일한 출처는 `src/game/ranking.ts`다 (점수 내림차순 → 소요 시간 오름차순 → 기록 시각 오름차순, 닉네임마다 최고 기록 하나, 상위 10개. 카테고리 탭은 그 카테고리 정답 수 → 판 전체 소요 시간 → 기록 시각). 파일을 읽고 `CLAUDE.md`의 "Ranking order"와 같은지 확인한다.
- 다르면 실패로 보고한다. 이 명령어는 규칙 코드를 고치지 않는다.

## 2. 순위 로직 테스트

`npx vitest run src/game/ranking.test.ts src/storage/LocalStorageRankingRepository.test.ts src/storage/saveRecordOnce.test.ts`를 실행한다. 실패하면 실패한 테스트 이름과 메시지를 보고하고 멈춘다.

## 3. 순위표 만들기 (기록 파일이 있을 때)

랭킹 기록은 사용자의 브라우저 `localStorage`(`quiz-game/v2/records`)에만 있어 직접 읽을 수 없다.

- 인자로 파일 경로를 받았으면: 그 파일(`GameRecord` 배열 JSON)을 읽어 `src/game/ranking.ts`의 `topRanking`, `topRankingByCategory` 규칙으로 순위표를 만든다. 순위는 직접 정렬하지 말고 아래처럼 Node로 계산한다 (Node 22.18 이상은 `.ts`를 바로 불러올 수 있다).

  ```
  node --input-type=module -e "import { readFileSync } from 'node:fs'; import { topRanking } from './src/game/ranking.ts'; const rs = JSON.parse(readFileSync(process.argv[1], 'utf8')); for (const [i, r] of topRanking(rs).entries()) console.log(i + 1, r.nickname, r.score, r.correctCount, r.durationSec, r.createdAt)" "<파일 경로>"
  ```
  카테고리별 순위도 같은 방식으로 `topRankingByCategory(rs, '<카테고리>')`를 쓴다.
- 파일이 없으면: 브라우저에서 기록을 내보내는 방법을 안내한다. 게임 페이지에서 개발자 도구(F12) → Console에 `copy(localStorage.getItem('quiz-game/v2/records'))`를 입력하면 클립보드에 복사되니, `records.json`으로 저장한 뒤 `/quiz-leaderboard records.json`으로 다시 실행하라고 한다. 이 경우도 1~2단계가 통과했으면 성공으로 본다.

## 4. 보고

```
## /quiz-leaderboard 결과
- 순위 규칙: ranking.ts와 CLAUDE.md 일치 여부
- 테스트: 통과 N개 / 실패 N개
- 순위표: (전체 상위 10, 카테고리별 1위) 또는 기록 내보내기 안내
```
