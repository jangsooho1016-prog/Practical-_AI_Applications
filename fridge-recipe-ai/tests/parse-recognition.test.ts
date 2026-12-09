import { describe, expect, it } from "vitest";
import {
  extractJsonString,
  parseAndNormalizeRecognition,
} from "@/lib/parse-recognition";

describe("parse-recognition", () => {
  it("T1-04: 코드펜스와 부가 설명이 섞인 응답도 파싱한다", () => {
    const raw =
      '다음은 결과입니다.\n```json\n{"isFoodImage": true, "ingredients": [{"name":"계란","category":"dairy_egg","quantity":"6개","confidence":"high"}], "notes": null}\n```\n끝.';
    const result = parseAndNormalizeRecognition(raw);
    expect(result.isFoodImage).toBe(true);
    expect(result.ingredients).toHaveLength(1);
    expect(result.ingredients[0]).toMatchObject({ name: "계란", category: "dairy_egg", quantity: "6개", confidence: "high" });
    expect(result.ingredients[0].id).toBeTruthy();
  });

  it("동의어를 표준화하고 중복을 병합한다 (높은 신뢰도/수량 우선)", () => {
    const raw = JSON.stringify({
      isFoodImage: true,
      ingredients: [
        { name: "달걀", category: "dairy_egg", quantity: null, confidence: "low" },
        { name: "계란", category: "dairy_egg", quantity: "6개", confidence: "high" },
        { name: "파", category: "vegetable", quantity: "1단", confidence: "medium" },
      ],
      notes: null,
    });
    const result = parseAndNormalizeRecognition(raw);
    expect(result.ingredients.map((i) => i.name).sort()).toEqual(["계란", "대파"]);
    const egg = result.ingredients.find((i) => i.name === "계란")!;
    expect(egg.confidence).toBe("high");
    expect(egg.quantity).toBe("6개");
  });

  it("알 수 없는 카테고리는 other, 알 수 없는 신뢰도는 low로 보정한다", () => {
    const raw = JSON.stringify({
      isFoodImage: true,
      ingredients: [{ name: "특이재료", category: "weird", quantity: 3, confidence: "super" }],
    });
    const item = parseAndNormalizeRecognition(raw).ingredients[0];
    expect(item.category).toBe("other");
    expect(item.confidence).toBe("low");
    expect(item.quantity).toBe("3");
  });

  it("40개를 초과하면 신뢰도 높은 순으로 40개로 절단한다", () => {
    const ingredients = [
      ...Array.from({ length: 30 }, (_, i) => ({ name: `저신뢰${i}`, category: "other", quantity: null, confidence: "low" })),
      ...Array.from({ length: 20 }, (_, i) => ({ name: `고신뢰${i}`, category: "other", quantity: null, confidence: "high" })),
    ];
    const result = parseAndNormalizeRecognition(JSON.stringify({ isFoodImage: true, ingredients }));
    expect(result.ingredients).toHaveLength(40);
    expect(result.ingredients.filter((i) => i.confidence === "high")).toHaveLength(20);
  });

  it("isFoodImage=false 와 빈 배열을 허용한다", () => {
    const result = parseAndNormalizeRecognition('{"isFoodImage": false, "ingredients": [], "notes": null}');
    expect(result.isFoodImage).toBe(false);
    expect(result.ingredients).toEqual([]);
  });

  it("깨진 JSON 은 예외를 던진다", () => {
    expect(() => parseAndNormalizeRecognition('{"isFoodImage": true, "ingredients": [')).toThrow();
    expect(() => parseAndNormalizeRecognition("JSON이 아닙니다")).toThrow();
    expect(() => extractJsonString("no braces")).toThrow();
  });
});
