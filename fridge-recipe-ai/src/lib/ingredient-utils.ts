import { MAX_INGREDIENT_NAME_LENGTH, SYNONYM_MAP } from "@/lib/constants";
import type {
  ConfirmedIngredient,
  EditableIngredient,
  IngredientCategory,
  RecognizedIngredient,
} from "@/types/ingredients";

const CONFIDENCE_RANK = { low: 0, medium: 1, high: 2 } as const;

export function cleanName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, " ");
  return SYNONYM_MAP[trimmed] ?? trimmed;
}

export function isValidName(name: string): boolean {
  const compact = name.replace(/\s+/g, "");
  return compact.length >= 1 && compact.length <= MAX_INGREDIENT_NAME_LENGTH;
}

export function toEditable(items: RecognizedIngredient[]): EditableIngredient[] {
  return items.map((item) => ({ ...item, source: "ai" as const }));
}

export function makeManualIngredient(
  name: string,
  category: IngredientCategory = "other",
): EditableIngredient {
  return {
    id: crypto.randomUUID(),
    name: cleanName(name),
    category,
    quantity: null,
    confidence: "high",
    source: "manual",
  };
}

/** 신뢰도순(low 먼저) 또는 카테고리순 정렬 */
export function sortIngredients(
  items: EditableIngredient[],
  mode: "confidence" | "category",
  categoryOrder: IngredientCategory[],
): EditableIngredient[] {
  const copy = [...items];
  if (mode === "confidence") {
    return copy.sort(
      (a, b) => CONFIDENCE_RANK[a.confidence] - CONFIDENCE_RANK[b.confidence] || a.name.localeCompare(b.name, "ko"),
    );
  }
  return copy.sort(
    (a, b) =>
      categoryOrder.indexOf(a.category) - categoryOrder.indexOf(b.category) ||
      a.name.localeCompare(b.name, "ko"),
  );
}

/** 중복 이름 병합 + ConfirmedIngredient 변환 (이름 기준) */
export function toConfirmedIngredients(items: EditableIngredient[]): ConfirmedIngredient[] {
  const map = new Map<string, ConfirmedIngredient>();
  for (const item of items) {
    const name = cleanName(item.name);
    if (!isValidName(name)) continue;
    const key = name.replace(/\s+/g, "");
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { name, category: item.category, quantity: item.quantity, source: item.source });
    } else {
      map.set(key, {
        ...existing,
        quantity: existing.quantity ?? item.quantity,
        source: existing.source === "ai" || item.source === "ai" ? "ai" : "manual",
      });
    }
  }
  return [...map.values()];
}
