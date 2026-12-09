import { z } from "zod";
import {
  CATEGORY_META,
  MAX_INGREDIENTS_COUNT,
  SYNONYM_MAP,
} from "@/lib/constants";
import type {
  Confidence,
  IngredientCategory,
  RecognizedIngredient,
} from "@/types/ingredients";

export class RecognitionParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RecognitionParseError";
  }
}

/** 코드펜스 제거 → 첫 `{` ~ 마지막 `}` 추출 */
export function extractJsonString(rawText: string): string {
  let text = rawText.trim();
  text = text.replace(/```(?:json|JSON)?/g, "").trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end < start) {
    throw new RecognitionParseError("JSON 객체를 찾을 수 없습니다.");
  }
  return text.slice(start, end + 1);
}

export function normalizeIngredientName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, " ");
  return SYNONYM_MAP[trimmed] ?? trimmed;
}

const rawSchema = z.object({
  isFoodImage: z.boolean(),
  ingredients: z
    .array(
      z.object({
        name: z.string().trim().min(1),
        category: z.string().optional().nullable(),
        quantity: z.union([z.string(), z.number()]).optional().nullable(),
        confidence: z.string().optional().nullable(),
      }),
    )
    .default([]),
  notes: z.string().optional().nullable(),
});

/** 병합·정렬 우선순위: 신뢰도 높은 항목 먼저 */
const CONFIDENCE_PRIORITY: Record<Confidence, number> = { high: 0, medium: 1, low: 2 };

function coerceCategory(value: string | null | undefined): IngredientCategory {
  if (value && value in CATEGORY_META) return value as IngredientCategory;
  return "other";
}

function coerceConfidence(value: string | null | undefined): Confidence {
  if (value === "high" || value === "medium" || value === "low") return value;
  return "low";
}

export interface ParsedRecognition {
  isFoodImage: boolean;
  ingredients: RecognizedIngredient[];
  notes: string | null;
}

export function parseAndNormalizeRecognition(rawText: string): ParsedRecognition {
  const jsonString = extractJsonString(rawText);
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(jsonString);
  } catch {
    throw new RecognitionParseError("JSON 파싱에 실패했습니다.");
  }
  const result = rawSchema.safeParse(parsedJson);
  if (!result.success) {
    throw new RecognitionParseError("응답 스키마 검증에 실패했습니다.");
  }
  const data = result.data;

  const merged = new Map<string, Omit<RecognizedIngredient, "id">>();
  for (const item of data.ingredients) {
    const name = normalizeIngredientName(item.name);
    if (!name) continue;
    const quantity =
      item.quantity === undefined || item.quantity === null || item.quantity === ""
        ? null
        : String(item.quantity);
    const candidate = {
      name,
      category: coerceCategory(item.category),
      quantity,
      confidence: coerceConfidence(item.confidence),
    };
    const key = name.replace(/\s+/g, "");
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, candidate);
      continue;
    }
    const better =
      CONFIDENCE_PRIORITY[candidate.confidence] < CONFIDENCE_PRIORITY[existing.confidence]
        ? candidate
        : existing;
    merged.set(key, {
      ...better,
      quantity: better.quantity ?? candidate.quantity ?? existing.quantity,
    });
  }

  const sorted = [...merged.values()].sort(
    (a, b) => CONFIDENCE_PRIORITY[a.confidence] - CONFIDENCE_PRIORITY[b.confidence],
  );
  const limited = sorted.slice(0, MAX_INGREDIENTS_COUNT);

  return {
    isFoodImage: data.isFoodImage,
    ingredients: limited.map((item) => ({ id: crypto.randomUUID(), ...item })),
    notes: data.notes && data.notes.trim() ? data.notes.trim() : null,
  };
}
