---
description: 선생님 보고서(teacher_report HTML)를 CSV 파일로 내보냅니다
argument-hint: "[보고서 HTML 경로] [&& /다음-명령어 ...]"
---

# /export-report — 보고서 CSV 내보내기

인자: `$ARGUMENTS`

첫 `&&` 앞부분이 이 명령어의 인자다 (보고서 HTML 경로, 선택). `&&` 뒤 명령어는 성공한 뒤 `.claude/commands/<이름>.md`를 읽고 이어서 실행한다. 실패하면 멈춘다.

## 할 일

1. `node scripts/teacher.mjs export [보고서 HTML 경로]`를 실행한다. 경로가 없으면 `teacher/`에서 가장 최근 `teacher_report_<날짜>.html`을 읽는다. 보고서가 없으면 "먼저 /create-report를 실행하세요"라고 보고하고 실패로 멈춘다.
2. 만들어지는 파일 (Excel에서 한글이 깨지지 않도록 UTF-8 BOM, 줄바꿈 CRLF):
   - `teacher/report_detailed_<날짜>.csv` — 학생별: 순위, 학생ID, 이름, 반, 평균점수, 평균게임점수, 퀴즈횟수, 약점카테고리, 등급
   - `teacher/report_summary_<날짜>.csv` — 요약: 등급 기준, 총 학생 수, 전체 평균, 최고·최저, 카테고리별 정답률, 반별 평균, 등급 분포
3. 검증: 두 파일이 생겼는지, 상세 CSV의 학생 수가 보고서의 "총 학생 수"와 같은지 확인한다. 다르면 실패로 보고한다.
4. 보고: 읽은 보고서 이름, 만든 CSV 두 개의 경로, 학생 수, 상세 CSV 앞 5줄 미리보기.

PDF가 필요하면 보고서 HTML을 브라우저로 열고 인쇄(Ctrl+P) → "PDF로 저장"을 쓰라고 안내한다 (이 명령어는 PDF를 만들지 않는다).
