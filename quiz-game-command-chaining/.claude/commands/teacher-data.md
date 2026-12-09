---
description: 선생님 모드용 학생 성적 데이터를 준비합니다 (가상 데이터 생성 또는 확인)
argument-hint: "[new [학생 수] [시드]] [&& /다음-명령어 ...]"
---

# /teacher-data — 학생 데이터 준비

인자: `$ARGUMENTS`

첫 `&&` 앞부분이 이 명령어의 인자다. `&&` 뒤 명령어는 이 명령어가 성공한 뒤 `.claude/commands/<이름>.md`를 읽고 이어서 실행한다. 실패하면 멈춘다.

## 데이터에 대해

- 앱의 실제 기록은 플레이한 사람 각자의 브라우저 `localStorage`에만 있어 여러 학생 기록을 한곳에 모을 수 없다 (서버 없음, `CLAUDE.md` 참고). 그래서 선생님 모드는 `teacher/student_data.json`을 데이터로 쓴다.
- 파일 구조: `{ note, generatedAt, seed, students: [{ id: "STU001", name, class: "1반", records: GameRecord[] }] }`. `records`는 앱의 `GameRecord`(`src/game/types.ts`)와 같은 모양이다.
- `node scripts/teacher.mjs generate`가 만드는 데이터는 **실습용 가상 데이터**다. 보고서에도 그렇게 표시된다. 실제 학생 데이터처럼 소개하지 않는다.

## 할 일

1. 인자가 `new`로 시작하거나 `teacher/student_data.json`이 없으면 `node scripts/teacher.mjs generate [학생 수] [시드]`를 실행한다 (기본 20명, 시드 20260831. 시드가 같으면 같은 데이터가 나온다). 이미 파일이 있는데 `new`를 받았으면 덮어쓴다는 점을 보고에 적는다.
2. 파일이 있으면 읽어서 검증한다: 학생마다 `id`·`name`·`class`가 있고 `records`가 1개 이상, 각 기록의 `categoryCorrect` 합이 `correctCount`와 같고 0~40 범위. 하나라도 어긋나면 실패로 보고한다.
3. 보고: 학생 수, 반별 인원, 기록 수, 기록 기간(가장 이른·늦은 `createdAt`), 가상 데이터 여부(`note`).
