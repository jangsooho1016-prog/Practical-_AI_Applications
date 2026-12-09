import { z } from "zod";
import { extractJsonString } from "@/lib/parse-recognition";
import { ALLERGY_SYNONYMS } from "@/lib/recipe-constants";
import type {
  GeneratedRecipe,
  RecipeCuisine,
  RecipeDifficulty,
  RecipeIngredientItem,
  RecipeStep,
} from "@/types/recipes";

export class RecipeParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RecipeParseError";
  }
}

const VALID_CUISINES = new Set<RecipeCuisine>([
  "korean",
  "western",
  "chinese",
  "japanese",
  "snack",
  "other",
]);

const VALID_DIFFICULTIES = new Set<RecipeDifficulty>(["easy", "medium", "hard"]);

const VALID_INGREDIENT_TYPES = new Set<RecipeIngredientItem["type"]>([
  "owned",
  "pantry",
  "missing",
]);

const rawIngredientSchema = z.object({
  name: z.string().trim().min(1),
  amount: z.union([z.string(), z.number()]).transform((v) => String(v).trim() || "적당량"),
  type: z.string().optional().nullable(),
});

const rawStepSchema = z.object({
  order: z.coerce.number().optional().nullable(),
  instruction: z.string().trim().min(1),
  timerMinutes: z.coerce.number().optional().nullable(),
});

const rawSubstitutionSchema = z.object({
  ingredient: z.string().trim().min(1),
  alternative: z.string().trim().min(1),
});

const rawRecipeSchema = z.object({
  title: z.string().trim().min(1),
  summary: z.string().trim().min(1),
  cuisine: z.string().optional().nullable(),
  difficulty: z.string().optional().nullable(),
  totalTimeMinutes: z.coerce.number().finite().positive(),
  servings: z.coerce.number().finite().positive().default(2),
  estimatedCaloriesPerServing: z.coerce.number().finite().optional().nullable(),
  ingredients: z.array(rawIngredientSchema).min(1),
  steps: z.array(rawStepSchema).min(1),
  substitutions: z.array(rawSubstitutionSchema).optional().default([]),
  tips: z
    .array(z.string().trim().min(1))
    .optional()
    .default([]),
});

const topLevelSchema = z.object({
  recipes: z.array(z.unknown()).min(1),
});

function coerceCuisine(value: string | null | undefined): RecipeCuisine {
  if (value && VALID_CUISINES.has(value as RecipeCuisine)) {
    return value as RecipeCuisine;
  }
  return "other";
}

function coerceDifficulty(value: string | null | undefined): RecipeDifficulty {
  if (value && VALID_DIFFICULTIES.has(value as RecipeDifficulty)) {
    return value as RecipeDifficulty;
  }
  return "medium";
}

function coerceIngredientType(value: string | null | undefined): RecipeIngredientItem["type"] {
  if (value && VALID_INGREDIENT_TYPES.has(value as RecipeIngredientItem["type"])) {
    return value as RecipeIngredientItem["type"];
  }
  return "missing";
}

/**
 * FR-2.4: matchRate = owned / (owned + missing) * 100
 * pantry는 분자·분모 모두에서 제외한다.
 */
export function calculateMatchStats(ingredients: RecipeIngredientItem[]): {
  matchRate: number;
  missingCount: number;
} {
  let ownedCount = 0;
  let missingCount = 0;
  for (const item of ingredients) {
    if (item.type === "owned") ownedCount += 1;
    else if (item.type === "missing") missingCount += 1;
  }
  const denom = ownedCount + missingCount;
  const matchRate = denom === 0 ? 100 : Math.round((ownedCount / denom) * 100);
  return { matchRate, missingCount };
}

function normalizeForMatch(text: string): string {
  return text.toLowerCase().replace(/\s+/g, "");
}

function expandExcludedTerms(excluded: string[]): {
  substringTerms: string[];
  exactIngredientTerms: string[];
} {
  const substringTerms = new Set<string>();
  const exactIngredientTerms = new Set<string>();

  for (const raw of excluded) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const normalized = normalizeForMatch(trimmed);
    if (!normalized) continue;

    const synonyms = ALLERGY_SYNONYMS[trimmed] ?? ALLERGY_SYNONYMS[normalized];
    if (synonyms) {
      for (const s of synonyms) {
        const ns = normalizeForMatch(s);
        if (ns.length >= 2) substringTerms.add(ns);
        else if (ns.length === 1) exactIngredientTerms.add(ns);
      }
      if (normalized.length === 1) {
        exactIngredientTerms.add(normalized);
      } else {
        substringTerms.add(normalized);
      }
    } else if (normalized.length === 1) {
      exactIngredientTerms.add(normalized);
    } else {
      substringTerms.add(normalized);
    }
  }

  return {
    substringTerms: [...substringTerms],
    exactIngredientTerms: [...exactIngredientTerms],
  };
}

/**
 * Safety Guard (PRD 4.3 & 5.1):
 * 제외/알레르기 키워드(동의어 포함)가 title, summary, ingredients, steps, substitutions, tips 중
 * 어느 곳에라도 나타나면 true를 반환한다.
 */
export function hasExcludedIngredientViolation(
  recipe: Pick<
    GeneratedRecipe,
    "title" | "summary" | "ingredients" | "steps" | "substitutions" | "tips"
  >,
  excludedIngredients: string[],
): boolean {
  if (!excludedIngredients || excludedIngredients.length === 0) return false;

  const { substringTerms, exactIngredientTerms } = expandExcludedTerms(excludedIngredients);
  if (substringTerms.length === 0 && exactIngredientTerms.length === 0) return false;

  // 1글자 알레르겐 정확 일치 검사 (재료명·대체재료명)
  if (exactIngredientTerms.length > 0) {
    const itemNames = [
      ...recipe.ingredients.map((i) => normalizeForMatch(i.name)),
      ...recipe.substitutions.flatMap((s) => [
        normalizeForMatch(s.ingredient),
        normalizeForMatch(s.alternative),
      ]),
    ];
    for (const term of exactIngredientTerms) {
      if (itemNames.some((name) => name === term)) return true;
    }
  }

  // 2글자 이상 키워드 전체 텍스트 검사
  if (substringTerms.length > 0) {
    const corpus = normalizeForMatch(
      [
        recipe.title,
        recipe.summary,
        ...recipe.ingredients.map((i) => i.name),
        ...recipe.steps.map((s) => s.instruction),
        ...recipe.substitutions.flatMap((s) => [s.ingredient, s.alternative]),
        ...recipe.tips,
      ].join(" "),
    );
    for (const term of substringTerms) {
      if (corpus.includes(term)) return true;
    }
  }

  return false;
}

export function parseAndNormalizeRecipes(rawText: string): GeneratedRecipe[] {
  let jsonString: string;
  try {
    jsonString = extractJsonString(rawText);
  } catch {
    throw new RecipeParseError("JSON 객체를 찾을 수 없습니다.");
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(jsonString);
  } catch {
    throw new RecipeParseError("JSON 파싱에 실패했습니다.");
  }

  const top = topLevelSchema.safeParse(parsedJson);
  if (!top.success) {
    throw new RecipeParseError("recipes 배열이 누락되었거나 비어 있습니다.");
  }

  const validRecipes: GeneratedRecipe[] = [];
  for (const rawItem of top.data.recipes) {
    const itemRes = rawRecipeSchema.safeParse(rawItem);
    if (!itemRes.success) continue;
    const item = itemRes.data;

    const ingredients: RecipeIngredientItem[] = item.ingredients.map((ing) => ({
      name: ing.name,
      amount: ing.amount,
      type: coerceIngredientType(ing.type),
    }));

    const steps: RecipeStep[] = item.steps
      .map((step, index) => ({
        order:
          typeof step.order === "number" && Number.isFinite(step.order) && step.order > 0
            ? Math.round(step.order)
            : index + 1,
        instruction: step.instruction,
        timerMinutes:
          typeof step.timerMinutes === "number" &&
          Number.isFinite(step.timerMinutes) &&
          step.timerMinutes > 0
            ? Math.round(step.timerMinutes)
            : null,
      }))
      .sort((a, b) => a.order - b.order)
      .map((step, index) => ({ ...step, order: index + 1 }));

    const calories =
      typeof item.estimatedCaloriesPerServing === "number" &&
      item.estimatedCaloriesPerServing > 0
        ? Math.round(item.estimatedCaloriesPerServing)
        : null;

    const { matchRate, missingCount } = calculateMatchStats(ingredients);

    validRecipes.push({
      schemaVersion: 1,
      tempId: crypto.randomUUID(),
      title: item.title,
      summary: item.summary,
      cuisine: coerceCuisine(item.cuisine),
      difficulty: coerceDifficulty(item.difficulty),
      totalTimeMinutes: Math.max(1, Math.round(item.totalTimeMinutes)),
      servings: Math.max(1, Math.round(item.servings)),
      estimatedCaloriesPerServing: calories,
      ingredients,
      steps,
      substitutions: item.substitutions,
      tips: item.tips,
      matchRate,
      missingCount,
    });
  }

  if (validRecipes.length === 0) {
    throw new RecipeParseError("유효한 레시피 항목이 없습니다.");
  }

  return validRecipes;
}
