---
description: 선생님 통합 대시보드 - 데이터 준비, 분석, 비교, 순위, 보고서, CSV 내보내기를 한 번에 실행합니다
argument-hint: "[new] [&& /다음-명령어 ...]"
---

# /teacher-dashboard — 선생님 모드 통합 명령어

인자: `$ARGUMENTS`

아래 명령어 파일들을 **순서대로** 읽고 각 파일의 지시를 그대로 따른다. 이 파일에 각 단계의 내용을 다시 적지 않는다: 단계별 동작을 바꾸려면 해당 명령어 파일만 고치면 된다.

- 첫 `&&` 앞부분이 이 명령어의 인자다. `new`를 받으면 1단계에 `new`를 넘겨 가상 데이터를 새로 만든다.
- 각 단계가 실패하면 즉시 멈추고, 실패한 단계와 오류, 실행하지 못한 단계를 보고한다.
- 각 단계의 상세 출력은 모아 두었다가 마지막 종합 리포트에 요약한다 (단계마다 긴 보고를 따로 하지 않는다).
- `&&` 뒤 명령어는 모든 단계가 성공한 뒤 이어서 실행한다.

| 단계 | 명령어 파일 | 넘길 인자 |
| --- | --- | --- |
| 1 | `.claude/commands/teacher-data.md` | `new`를 받았으면 `new`, 아니면 없음 |
| 2 | `.claude/commands/grade-analyzer.md` | 없음 |
| 3 | `.claude/commands/student-compare.md` | 없음 (반별 비교) |
| 4 | `.claude/commands/teacher-leaderboard.md` | 없음 |
| 5 | `.claude/commands/create-report.md` | 없음 |
| 6 | `.claude/commands/export-report.md` | 없음 (5단계에서 만든 보고서) |

## 종합 리포트

```
## 🎯 선생님 대시보드 (YYYY-MM-DD)
| 단계 | 결과 |   (1~6단계 ✅/❌)

### 한눈에 보기
총 학생 수 / 전체 평균 / 최고 / 최저 (2단계 출력)

### 학급 전체 강점·약점
### 반별 비교 요약
### 우수 학생 (게임 점수 순위 상위 5명)
### 등급 분포와 기준 (5단계 출력)
### 지도가 필요한 학생 (D 등급, 성적 하락)
### 교육 제안 2~3가지

📄 보고서: teacher/teacher_report_YYYY-MM-DD.html
📑 CSV: teacher/report_detailed_YYYY-MM-DD.csv, teacher/report_summary_YYYY-MM-DD.csv
```

데이터가 가상 데이터(`note` 필드)면 리포트 맨 위에 한 줄로 밝힌다.
