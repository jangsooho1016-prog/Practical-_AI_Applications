import { NextResponse } from "next/server";
import { z } from "zod";
import { CATEGORY_META } from "@/lib/constants";
import { generateRecipesWithOpenRouter } from "@/lib/openrouter-recipe";
import {
  DEFAULT_RECIPE_PREFERENCES,
  RECIPE_MAX_EXCLUDE_TITLES,
  RECIPE_REQUEST_BODY_MAX_BYTES,
} from "@/lib/recipe-constants";
import {
  computeRecipeCacheKey,
  prepareIngredientsForPrompt,
  recipeCache,
  recipeIpRateLimiter,
} from "@/lib/recipe-guards";
import type { ConfirmedIngredient, IngredientCategory } from "@/types/ingredients";
import {
  RecipeApiError,
  type GenerateRecipesResponse,
  type RecipeApiErrorResponse,
  type RecipePreferences,
} from "@/types/recipes";

export const runtime = "nodejs";
export const maxDuration = 60;

const ingredientItemSchema = z.object({
  name: z.string().trim().min(1),
  category: z.string().optional().default("other"),
  quantity: z.string().nullable().optional().default(null),
  source: z.enum(["ai", "manual"]).optional().default("ai"),
});

const preferencesSchema = z
  .object({
    maxTimeMinutes: z.union([z.literal(15), z.literal(30), z.literal(60), z.null()]).optional(),
    difficulty: z.enum(["easy", "medium", "any"]).optional(),
    cuisine: z.enum(["korean", "western", "chinese", "japanese", "snack", "any"]).optional(),
    servings: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
    excludedIngredients: z.array(z.string().trim().min(1)).max(30).optional(),
    assumePantry: z.boolean().optional(),
    extraInstructions: z.array(z.string().trim().min(1)).max(10).optional(),
  })
  .optional();

const requestSchema = z.object({
  ingredients: z.array(ingredientItemSchema),
  preferences: preferencesSchema,
  excludeTitles: z.array(z.string().trim().min(1)).optional().default([]),
});

function errorResponse(err: RecipeApiError) {
  const body: RecipeApiErrorResponse = {
    error: {
      code: err.code,
      message: err.message,
      ...(err.retryAfterSec !== undefined ? { retryAfterSec: err.retryAfterSec } : {}),
    },
  };
  const headers: Record<string, string> = {};
  if (err.retryAfterSec !== undefined) headers["Retry-After"] = String(err.retryAfterSec);
  return NextResponse.json(body, { status: err.status, headers });
}

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "local";
}

function toCategory(value: string): IngredientCategory {
  return value in CATEGORY_META ? (value as IngredientCategory) : "other";
}

export async function POST(req: Request) {
  try {
    const contentLength = Number(req.headers.get("content-length") ?? 0);
    if (contentLength > RECIPE_REQUEST_BODY_MAX_BYTES) {
      throw new RecipeApiError("UPSTREAM_MODEL_ERROR", 413, "요청 본문이 너무 커요.");
    }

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
      rawJson = await req.json();
    } catch {
      throw new RecipeApiError("EMPTY_INGREDIENTS", 400, "요청 형식이 올바르지 않아요.");
    }

    const parsed = requestSchema.safeParse(rawJson);
    if (!parsed.success) {
      throw new RecipeApiError("EMPTY_INGREDIENTS", 400, "재료를 1개 이상 입력해주세요.");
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
    const preferences: RecipePreferences = {
      maxTimeMinutes:
        prefInput.maxTimeMinutes !== undefined
          ? prefInput.maxTimeMinutes
          : DEFAULT_RECIPE_PREFERENCES.maxTimeMinutes,
      difficulty: prefInput.difficulty ?? DEFAULT_RECIPE_PREFERENCES.difficulty,
      cuisine: prefInput.cuisine ?? DEFAULT_RECIPE_PREFERENCES.cuisine,
      servings: prefInput.servings ?? DEFAULT_RECIPE_PREFERENCES.servings,
      excludedIngredients:
        prefInput.excludedIngredients ?? DEFAULT_RECIPE_PREFERENCES.excludedIngredients,
      assumePantry: prefInput.assumePantry ?? DEFAULT_RECIPE_PREFERENCES.assumePantry,
      extraInstructions:
        prefInput.extraInstructions ?? DEFAULT_RECIPE_PREFERENCES.extraInstructions,
    };

    const excludeTitles = parsed.data.excludeTitles.slice(0, RECIPE_MAX_EXCLUDE_TITLES);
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
    if (err instanceof RecipeApiError) return errorResponse(err);
    console.error(
      "[recipes/generate] unexpected error",
      err instanceof Error ? err.message : "unknown",
    );
    return errorResponse(
      new RecipeApiError(
        "UPSTREAM_MODEL_ERROR",
        502,
        "레시피 생성 중 알 수 없는 오류가 발생했어요. 다시 시도해 주세요.",
      ),
    );
  }
}
