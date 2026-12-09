import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { CATEGORY_META } from "@/lib/constants";
import {
  BodyTooLargeError,
  codedErrorResponse,
  getClientIp,
  InvalidJsonBodyError,
  readJsonBodyWithLimit,
} from "@/lib/http";
import { generateRecipesWithOpenRouter } from "@/lib/openrouter-recipe";
import {
  ALLOWED_EXTRA_INSTRUCTIONS,
  DEFAULT_RECIPE_PREFERENCES,
  RECIPE_MAX_EXCLUDE_TITLE_LENGTH,
  RECIPE_MAX_EXCLUDE_TITLES,
  RECIPE_MAX_EXCLUDED_INGREDIENT_LENGTH,
  RECIPE_MAX_EXCLUDED_INGREDIENTS,
  RECIPE_MAX_INGREDIENT_NAME_LENGTH,
  RECIPE_MAX_INGREDIENT_QUANTITY_LENGTH,
  RECIPE_MAX_REQUEST_INGREDIENTS,
  RECIPE_REQUEST_BODY_MAX_BYTES,
} from "@/lib/recipe-constants";
import {
  computeRecipeCacheKey,
  prepareIngredientsForPrompt,
  recipeCache,
  recipeIpRateLimiter,
} from "@/lib/recipe-guards";
import { recipePreferencesSchema } from "@/lib/recipe-schemas";
import { getProfile } from "@/lib/saved-recipes-repo";
import type { ConfirmedIngredient, IngredientCategory } from "@/types/ingredients";
import {
  RecipeApiError,
  type GenerateRecipesResponse,
  type RecipePreferences,
} from "@/types/recipes";

export const runtime = "nodejs";
export const maxDuration = 60;

const ingredientItemSchema = z.object({
  name: z.string().trim().min(1).max(RECIPE_MAX_INGREDIENT_NAME_LENGTH),
  category: z.string().max(40).optional().default("other"),
  quantity: z.string().max(RECIPE_MAX_INGREDIENT_QUANTITY_LENGTH).nullable().optional().default(null),
  source: z.enum(["ai", "manual"]).optional().default("ai"),
});

const requestSchema = z.object({
  ingredients: z.array(ingredientItemSchema).max(RECIPE_MAX_REQUEST_INGREDIENTS),
  preferences: recipePreferencesSchema.optional(),
  excludeTitles: z
    .array(z.string().trim().min(1).max(RECIPE_MAX_EXCLUDE_TITLE_LENGTH))
    .max(200)
    .optional()
    .default([]),
});

const VALIDATION_MESSAGES: Record<string, string> = {
  excludedIngredients: `제외/알레르기 재료는 최대 ${RECIPE_MAX_EXCLUDED_INGREDIENTS}개, 각 ${RECIPE_MAX_EXCLUDED_INGREDIENT_LENGTH}자까지 입력할 수 있어요.`,
  extraInstructions: "추가 조건 값이 올바르지 않아요.",
  ingredients: `재료는 이름 ${RECIPE_MAX_INGREDIENT_NAME_LENGTH}자, 수량 ${RECIPE_MAX_INGREDIENT_QUANTITY_LENGTH}자까지 입력할 수 있어요.`,
  excludeTitles: "이전 추천 목록 값이 올바르지 않아요. 처음부터 다시 추천받아 주세요.",
};

function describeValidationError(error: z.ZodError): string {
  for (const issue of error.issues) {
    for (const key of issue.path) {
      if (typeof key === "string" && VALIDATION_MESSAGES[key]) return VALIDATION_MESSAGES[key];
    }
  }
  return "요청 값이 올바르지 않아요. 조건을 확인한 뒤 다시 시도해 주세요.";
}

/**
 * Safety Guard 보강: 로그인 사용자는 서버에 저장된 프로필 알레르기를 항상 제외 목록에 강제 병합한다.
 * (클라이언트가 누락·조작해도 안전 보장) — 실패해도 게스트 흐름처럼 계속 진행한다.
 */
function getServerSideAllergies(req: Request): string[] {
  try {
    const user = getSessionUser(req);
    if (!user) return [];
    return getProfile(user.id)?.allergies ?? [];
  } catch (err) {
    console.error(
      "[recipes/generate] profile allergy lookup failed",
      err instanceof Error ? err.message : "unknown",
    );
    return [];
  }
}

function mergeExcluded(serverAllergies: string[], clientExcluded: string[]): string[] {
  const seen = new Set<string>();
  const merged: string[] = [];
  // 서버 알레르기를 앞에 두어 상한 절단 시에도 항상 유지되게 한다.
  for (const raw of [...serverAllergies, ...clientExcluded]) {
    const item = raw.trim();
    const key = item.toLowerCase();
    if (!item || seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged.slice(0, RECIPE_MAX_EXCLUDED_INGREDIENTS);
}

function toCategory(value: string): IngredientCategory {
  return value in CATEGORY_META ? (value as IngredientCategory) : "other";
}

export async function POST(req: Request) {
  try {
    const rate = recipeIpRateLimiter.check(getClientIp(req));
    if (!rate.allowed) {
      throw new RecipeApiError(
        "RATE_LIMITED",
        429,
        "요청이 너무 잦아요. 잠시 후 다시 시도해주세요.",
        rate.retryAfterSec,
      );
    }

    let rawJson: unknown;
    try {
      // Content-Length 가 없는 chunked 요청도 실제 바이트 수로 상한 검사
      rawJson = await readJsonBodyWithLimit(req, RECIPE_REQUEST_BODY_MAX_BYTES);
    } catch (err) {
      if (err instanceof BodyTooLargeError) {
        throw new RecipeApiError("PAYLOAD_TOO_LARGE", 413, "요청 본문이 너무 커요.");
      }
      if (err instanceof InvalidJsonBodyError) {
        throw new RecipeApiError("INVALID_REQUEST", 400, "요청 형식이 올바르지 않아요.");
      }
      throw err;
    }

    const parsed = requestSchema.safeParse(rawJson);
    if (!parsed.success) {
      throw new RecipeApiError("VALIDATION_ERROR", 400, describeValidationError(parsed.error));
    }

    if (parsed.data.ingredients.length === 0) {
      throw new RecipeApiError("EMPTY_INGREDIENTS", 400, "재료를 1개 이상 입력해주세요.");
    }

    const rawIngredients: ConfirmedIngredient[] = parsed.data.ingredients.map((item) => ({
      name: item.name,
      category: toCategory(item.category),
      quantity: item.quantity ?? null,
      source: item.source,
    }));

    const { items: preparedIngredients } = prepareIngredientsForPrompt(rawIngredients);
    if (preparedIngredients.length === 0) {
      throw new RecipeApiError("EMPTY_INGREDIENTS", 400, "재료를 1개 이상 입력해주세요.");
    }

    const prefInput = parsed.data.preferences ?? {};
    const excludedIngredients = mergeExcluded(
      getServerSideAllergies(req),
      prefInput.excludedIngredients ?? DEFAULT_RECIPE_PREFERENCES.excludedIngredients,
    );
    const extraInstructions = (
      prefInput.extraInstructions ?? DEFAULT_RECIPE_PREFERENCES.extraInstructions ?? []
    ).filter((text) => ALLOWED_EXTRA_INSTRUCTIONS.has(text));

    const preferences: RecipePreferences = {
      maxTimeMinutes:
        prefInput.maxTimeMinutes !== undefined
          ? prefInput.maxTimeMinutes
          : DEFAULT_RECIPE_PREFERENCES.maxTimeMinutes,
      difficulty: prefInput.difficulty ?? DEFAULT_RECIPE_PREFERENCES.difficulty,
      cuisine: prefInput.cuisine ?? DEFAULT_RECIPE_PREFERENCES.cuisine,
      servings: prefInput.servings ?? DEFAULT_RECIPE_PREFERENCES.servings,
      excludedIngredients,
      assumePantry: prefInput.assumePantry ?? DEFAULT_RECIPE_PREFERENCES.assumePantry,
      extraInstructions,
    };

    // 가장 최근에 추천된 제목을 유지 (클라이언트는 오래된 것부터 누적)
    const excludeTitles = parsed.data.excludeTitles.slice(-RECIPE_MAX_EXCLUDE_TITLES);
    const cacheKey = computeRecipeCacheKey(preparedIngredients, preferences, excludeTitles);
    const started = Date.now();

    const cached = recipeCache.get(cacheKey);
    if (cached) {
      const latencyMs = Date.now() - started;
      console.info(
        JSON.stringify({
          route: "recipes/generate",
          ingredientCount: preparedIngredients.length,
          model: cached.model,
          latencyMs,
          retried: false,
          jsonModeFallback: false,
          cached: true,
          partial: cached.partial,
        }),
      );
      const body: GenerateRecipesResponse = {
        recipes: cached.recipes.map((r) => ({ ...r, tempId: crypto.randomUUID() })),
        partial: cached.partial,
        meta: {
          model: cached.model,
          latencyMs,
          retried: false,
          jsonModeFallback: false,
          cached: true,
          generatedAt: new Date().toISOString(),
        },
      };
      return NextResponse.json(body);
    }

    const result = await generateRecipesWithOpenRouter({
      ingredients: preparedIngredients,
      preferences,
      excludeTitles,
    });

    const latencyMs = Date.now() - started;
    console.info(
      JSON.stringify({
        route: "recipes/generate",
        ingredientCount: preparedIngredients.length,
        model: result.model,
        latencyMs,
        retried: result.retried,
        jsonModeFallback: result.jsonModeFallback,
        cached: false,
        partial: result.partial,
      }),
    );

    recipeCache.set(cacheKey, {
      recipes: result.recipes.map(({ tempId: _tempId, ...rest }) => rest),
      partial: result.partial,
      model: result.model,
    });

    const body: GenerateRecipesResponse = {
      recipes: result.recipes,
      partial: result.partial,
      meta: {
        model: result.model,
        latencyMs,
        retried: result.retried,
        jsonModeFallback: result.jsonModeFallback,
        cached: false,
        generatedAt: new Date().toISOString(),
      },
    };
    return NextResponse.json(body);
  } catch (err) {
    if (err instanceof RecipeApiError) return codedErrorResponse(err);
    console.error(
      "[recipes/generate] unexpected error",
      err instanceof Error ? err.message : "unknown",
    );
    return codedErrorResponse(
      new RecipeApiError(
        "UPSTREAM_MODEL_ERROR",
        502,
        "레시피 생성 중 알 수 없는 오류가 발생했어요. 다시 시도해 주세요.",
      ),
    );
  }
}
