---
description: 우수 학생 순위 (리더보드)
argument-hint: "[카테고리] [&& /다음-명령어 ...]"
---

# /teacher-leaderboard — 우수 학생 순위

인자: `$ARGUMENTS`

첫 `&&` 앞부분이 이 명령어의 인자다. `&&` 뒤 명령어는 성공한 뒤 `.claude/commands/<이름>.md`를 읽고 이어서 실행한다.

1. `teacher/student_data.json`이 없으면 "먼저 /teacher-data를 실행하세요"라고 보고하고 실패로 멈춘다.
2. `node scripts/teacher.mjs leaderboard [카테고리]`를 실행한다. 이 스크립트는 앱과 같은 순위 규칙(`src/game/ranking.ts`의 `topRanking`/`topRankingByCategory`)을 그대로 불러 쓴다. 순위를 직접 다시 정렬하지 않는다.
3. 인자가 없으면 전체 순위 다음에 카테고리 4개(`한국사`, `과학`, `지리`, `일반상식`)도 각각 실행해서 카테고리별 1~3위를 함께 보여 준다.
4. 보고: 전체 상위 10명 표(순위, 이름, 반, 점수, 정답 수, 소요 시간), 카테고리별 상위 3명, 순위 기준 한 줄 설명. 이 순위는 "한 판 최고 게임 점수" 기준이고, 보고서(`/create-report`)의 등급은 "평균 점수" 기준이라 순서가 다를 수 있다고 알린다.
