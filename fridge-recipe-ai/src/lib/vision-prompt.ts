/** FR-1.3 Vision 프롬프트. system 메시지를 쓰지 않고 user 텍스트 파트에 통합한다. */
export function buildVisionPrompt(isRetry = false): string {
  const base = `당신은 냉장고/식재료 사진을 분석하는 식재료 인식 전문가입니다.
첨부된 이미지에서 보이는 식재료를 찾아 아래 JSON 스키마에 맞게 "JSON만" 출력하세요.
설명 문장, 마크다운, 코드펜스는 절대 출력하지 마세요.

규칙:
1. 이미지가 음식/식재료/냉장고와 관련 없으면 isFoodImage를 false로, ingredients를 빈 배열로 반환하세요.
2. 식재료 이름(name)은 한국어 표준 명칭 하나로 통일하세요. (예: 달걀 → 계란)
3. category는 다음 중 하나: vegetable, fruit, meat, seafood, dairy_egg, grain_noodle, seasoning, processed, beverage, other
4. quantity는 눈에 보이는 대략의 수량 문자열(예: "3개", "1팩", "절반")이며, 알 수 없으면 null입니다.
5. confidence는 high(명확히 식별), medium(대체로 확실), low(불확실) 중 하나입니다.
6. 보이지 않거나 가려져서 확인할 수 없는 재료는 추측하여 추가하지 마세요.
7. 같은 재료는 하나로 합치세요.
8. 최대 40개까지만 출력하세요.

출력 JSON 스키마:
{
  "isFoodImage": boolean,
  "ingredients": [
    { "name": string, "category": string, "quantity": string | null, "confidence": "high" | "medium" | "low" }
  ],
  "notes": string | null
}
(notes: 사진이 어둡거나 일부만 보이는 등 참고사항 한 문장, 없으면 null)`;

  if (!isRetry) return base;
  return `${base}

주의: 이전 응답이 유효한 JSON 형식이 아니었습니다. 코드펜스나 부가 설명 없이 반드시 유효한 JSON 객체 하나만 출력하세요.`;
}
