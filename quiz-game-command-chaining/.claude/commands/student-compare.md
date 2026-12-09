---
description: 반끼리 또는 두 학생의 성적을 비교합니다
argument-hint: "[학생ID|이름 학생ID|이름] [&& /다음-명령어 ...]"
---

# /student-compare — 성적 비교

인자: `$ARGUMENTS`

첫 `&&` 앞부분이 이 명령어의 인자다. `&&` 뒤 명령어는 성공한 뒤 `.claude/commands/<이름>.md`를 읽고 이어서 실행한다.

1. `teacher/student_data.json`이 없으면 "먼저 /teacher-data를 실행하세요"라고 보고하고 실패로 멈춘다.
2. 인자에 학생 두 명(ID `STU001` 또는 이름)이 있으면 `node scripts/teacher.mjs compare <학생1> <학생2>`, 없으면 `node scripts/teacher.mjs compare`(반별 비교)를 실행한다. 학생을 찾지 못하면 실패.
3. 보고:
   - 반별 비교: 반마다 평균과 카테고리 정답률 표, 가장 차이가 큰 카테고리와 그 폭, 반별로 보충이 필요한 카테고리
   - 두 학생 비교: 항목별 표, 각자의 강점·약점, 추세(최근 절반 − 앞 절반, 양수면 오르는 중)
   - 숫자는 스크립트 출력에서만 가져온다.
