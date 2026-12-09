import { createHash } from "node:crypto";
import {
  RECIPE_CACHE_MAX_ENTRIES,
  RECIPE_CACHE_TTL_MS,
  RECIPE_IP_RATE_LIMIT_MAX,
  RECIPE_IP_RATE_LIMIT_WINDOW_MS,
  RECIPE_MAX_INGREDIENTS,
} from "@/lib/recipe-constants";
import { IpRateLimiter } from "@/lib/server-guards";
import type { ConfirmedIngredient } from "@/types/ingredients";
import type { GeneratedRecipe, RecipePreferences } from "@/types/recipes";

/**
 * 재료 정규화 + 중복 제거 + 최대 60개 절단(수동 추가 우선 — PRD 5.3)
 */
export function prepareIngredientsForPrompt(ingredients: ConfirmedIngredient[]): {
  items: ConfirmedIngredient[];
  truncated: boolean;
} {
  const deduped = new Map<string, ConfirmedIngredient>();
  for (const ing of ingredients) {
    const name = ing.name.trim().replace(/\s+/g, " ");
    if (!name) continue;
    const key = name.toLowerCase().replace(/\s+/g, "");
    const existing = deduped.get(key);
    if (!existing) {
      deduped.set(key, {
        ...ing,
        name,
        quantity: ing.quantity?.trim() || null,
      });
    } else if (ing.source === "manual" && existing.source !== "manual") {
      deduped.set(key, {
        ...ing,
        name,
        quantity: ing.quantity?.trim() || existing.quantity,
      });
    }
  }

  const all = [...deduped.values()];
  if (all.length <= RECIPE_MAX_INGREDIENTS) {
    return { items: all, truncated: false };
  }

  // 수동 추가 항목 우선 배치 후 60개로 절단
  const prioritized = [
    ...all.filter((i) => i.source === "manual"),
    ...all.filter((i) => i.source !== "manual"),
  ];
  return {
    items: prioritized.slice(0, RECIPE_MAX_INGREDIENTS),
    truncated: true,
  };
}

export function computeRecipeCacheKey(
  ingredients: ConfirmedIngredient[],
  preferences: RecipePreferences,
  excludeTitles: string[] = [],
): string {
  const canonical = {
    ingredients: [...ingredients]
      .map((i) => ({
        name: i.name.trim().toLowerCase(),
        quantity: i.quantity?.trim() ?? null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "ko")),
    preferences: {
      maxTimeMinutes: preferences.maxTimeMinutes,
      difficulty: preferences.difficulty,
      cuisine: preferences.cuisine,
      servings: preferences.servings,
      excludedIngredients: [...preferences.excludedIngredients]
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
        .sort(),
      assumePantry: preferences.assumePantry,
      extraInstructions: [...(preferences.extraInstructions ?? [])]
        .map((s) => s.trim())
        .filter(Boolean)
        .sort(),
    },
    excludeTitles: [...excludeTitles]
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
      .sort(),
  };

  const hex = createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
  return `sha256:${hex}`;
}

export interface CachedRecipeResult {
  recipes: Omit<GeneratedRecipe, "tempId">[];
  partial: boolean;
  model: string;
}

export class RecipeCache {
  private store = new Map<string, { value: CachedRecipeResult; expiresAt: number }>();

  constructor(
    private ttlMs = RECIPE_CACHE_TTL_MS,
    private maxEntries = RECIPE_CACHE_MAX_ENTRIES,
  ) {}

  get(key: string, now = Date.now()): CachedRecipeResult | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= now) {
      this.store.delete(key);
      return null;
    }
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key: string, value: CachedRecipeResult, now = Date.now()) {
    this.store.delete(key);
    this.store.set(key, { value, expiresAt: now + this.ttlMs });
    while (this.store.size > this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest === undefined) break;
      this.store.delete(oldest);
    }
  }

  get size() {
    return this.store.size;
  }

  clear() {
    this.store.clear();
  }
}

export const recipeIpRateLimiter = new IpRateLimiter(
  RECIPE_IP_RATE_LIMIT_MAX,
  RECIPE_IP_RATE_LIMIT_WINDOW_MS,
);
export const recipeCache = new RecipeCache();
