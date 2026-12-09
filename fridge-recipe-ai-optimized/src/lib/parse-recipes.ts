import { z } from "zod";
import { extractJsonString } from "@/lib/parse-recognition";
import {
  ALLERGY_SYNONYMS,
  RECIPE_FIELD_LIMITS as L,
} from "@/lib/recipe-constants";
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

function clip(text: string, max: number): string {
  return text.length > max ? text.slice(0, max).trimEnd() : text;
}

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

const ASCII_TERM_RE = /^[a-z0-9][a-z0-9\s-]*$/;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * 한 번 계산해 여러 레시피 검사에 재사용하는 제외 재료 매처.
 * - substringTerms: 2글자 이상 한글/혼합 키워드 (공백 제거 후 부분 문자열 검사)
 * - exactIngredientTerms: 1글자 키워드 (재료명 정확 일치)
 * - wordPatterns: 영문 키워드 (단어 경계 검사 — egg ≠ eggplant, ham ≠ graham)
 */
export interface CompiledExcludedTerms {
  substringTerms: string[];
  exactIngredientTerms: string[];
  wordPatterns: RegExp[];
}

export function compileExcludedTerms(excluded: string[]): CompiledExcludedTerms {
  const substringTerms = new Set<string>();
  const exactIngredientTerms = new Set<string>();
  const asciiTerms = new Set<string>();

  const addTerm = (rawTerm: string) => {
    const lower = rawTerm.trim().toLowerCase().replace(/\s+/g, " ");
    if (!lower) return;
    if (ASCII_TERM_RE.test(lower)) {
      asciiTerms.add(lower);
      return;
    }
    const ns = normalizeForMatch(lower);
    if (ns.length >= 2) substringTerms.add(ns);
    else if (ns.length === 1) exactIngredientTerms.add(ns);
  };

  for (const raw of excluded) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const normalized = normalizeForMatch(trimmed);
    if (!normalized) continue;

    const synonyms = ALLERGY_SYNONYMS[trimmed] ?? ALLERGY_SYNONYMS[normalized];
    if (synonyms) {
      for (const s of synonyms) addTerm(s);
    }
    addTerm(trimmed);
  }

  const wordPatterns = [...asciiTerms].map(
    (term) =>
      new RegExp(
        `(?<![a-z])${term.split(" ").map(escapeRegExp).join("[\\s-]*")}(?:s|es)?(?![a-z])`,
        "i",
      ),
  );

  return {
    substringTerms: [...substringTerms],
    exactIngredientTerms: [...exactIngredientTerms],
    wordPatterns,
  };
}

function isCompiled(value: string[] | CompiledExcludedTerms): value is CompiledExcludedTerms {
  return !Array.isArray(value);
}

/**
 * Safety Guard (PRD 4.3 & 5.1):
 * 제외/알레르기 키워드(동의어 포함)가 title, summary, ingredients, steps, substitutions, tips 중
 * 어느 곳에라도 나타나면 true를 반환한다.
 * 여러 레시피를 검사할 때는 compileExcludedTerms() 결과를 넘기면 사전 확장을 1회만 수행한다.
 */
export function hasExcludedIngredientViolation(
  recipe: Pick<
    GeneratedRecipe,
    "title" | "summary" | "ingredients" | "steps" | "substitutions" | "tips"
  >,
  excludedIngredients: string[] | CompiledExcludedTerms,
): boolean {
  if (!excludedIngredients) return false;
  if (!isCompiled(excludedIngredients) && excludedIngredients.length === 0) return false;

  const { substringTerms, exactIngredientTerms, wordPatterns } = isCompiled(excludedIngredients)
    ? excludedIngredients
    : compileExcludedTerms(excludedIngredients);
  if (substringTerms.length === 0 && exactIngredientTerms.length === 0 && wordPatterns.length === 0) {
    return false;
  }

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

  const rawCorpus = [
    recipe.title,
    recipe.summary,
    ...recipe.ingredients.map((i) => i.name),
    ...recipe.steps.map((s) => s.instruction),
    ...recipe.substitutions.flatMap((s) => [s.ingredient, s.alternative]),
    ...recipe.tips,
  ].join(" ");

  // 2글자 이상 키워드 전체 텍스트 검사
  if (substringTerms.length > 0) {
    const corpus = normalizeForMatch(rawCorpus);
    for (const term of substringTerms) {
      if (corpus.includes(term)) return true;
    }
  }

  // 영문 키워드는 단어 경계 검사
  if (wordPatterns.length > 0) {
    const lowerCorpus = rawCorpus.toLowerCase();
    for (const pattern of wordPatterns) {
      if (pattern.test(lowerCorpus)) return true;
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

    // 저장 스키마(saved-recipes-repo)와 같은 상한으로 잘라 저장 실패를 방지한다.
    const ingredients: RecipeIngredientItem[] = item.ingredients
      .slice(0, L.maxIngredients)
      .map((ing) => ({
        name: clip(ing.name, L.ingredientName),
        amount: clip(ing.amount, L.amount),
        type: coerceIngredientType(ing.type),
      }));

    const steps: RecipeStep[] = item.steps
      .map((step, index) => ({
        order:
          typeof step.order === "number" && Number.isFinite(step.order) && step.order > 0
            ? Math.round(step.order)
            : index + 1,
        instruction: clip(step.instruction, L.stepInstruction),
        timerMinutes:
          typeof step.timerMinutes === "number" &&
          Number.isFinite(step.timerMinutes) &&
          step.timerMinutes > 0
            ? Math.min(L.maxTimerMinutes, Math.round(step.timerMinutes))
            : null,
      }))
      .sort((a, b) => a.order - b.order)
      .slice(0, L.maxSteps)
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
      title: clip(item.title, L.title),
      summary: clip(item.summary, L.summary),
      cuisine: coerceCuisine(item.cuisine),
      difficulty: coerceDifficulty(item.difficulty),
      totalTimeMinutes: Math.min(L.maxTotalTimeMinutes, Math.max(1, Math.round(item.totalTimeMinutes))),
      servings: Math.min(L.maxServings, Math.max(1, Math.round(item.servings))),
      estimatedCaloriesPerServing: calories,
      ingredients,
      steps,
      substitutions: item.substitutions.slice(0, L.maxSubstitutions).map((sub) => ({
        ingredient: clip(sub.ingredient, L.substitutionText),
        alternative: clip(sub.alternative, L.substitutionText),
      })),
      tips: item.tips.slice(0, L.maxTips).map((tip) => clip(tip, L.tip)),
      matchRate,
      missingCount,
    });
  }

  if (validRecipes.length === 0) {
    throw new RecipeParseError("유효한 레시피 항목이 없습니다.");
  }

  return validRecipes;
}
