// 테스트 전용: 실제 문제 파일을 그대로 읽어 쓴다. 앱 코드는 loadQuestions로 실행 중에 불러오므로 이 파일을 import하지 않는다.
import raw from '../../public/questions.json'
import { CATEGORIES, QUESTIONS_PER_CATEGORY } from '../game/types'
import { parseQuestions } from './questions'

/** public/questions.json 전체. 문제를 추가하면 커진다. 문제 파일 자체를 검사할 때 쓴다. */
export const bankQuestions = parseQuestions(raw)

/**
 * 게임 규칙 테스트용 고정 40문제: 카테고리 순서대로 파일 앞쪽의 10문제씩 (id 1~40, 한국사 1~10 … 일반상식 31~40).
 * /quiz-add·/quiz-daily는 새 문제를 파일 끝에 붙이므로, 문제 은행이 커져도 이 세트와 점수 계산 기대값은 바뀌지 않는다.
 */
export const questions = CATEGORIES.flatMap((category) =>
  bankQuestions.filter((q) => q.category === category).slice(0, QUESTIONS_PER_CATEGORY),
)
