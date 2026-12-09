import { createHash } from "node:crypto";
import { z } from "zod";
import { getDb } from "@/lib/db/sqlite";
import { calculateMatchStats } from "@/lib/parse-recipes";
import {
  MAX_SAVED_RECIPES_PER_USER,
  MAX_SCAN_HISTORIES_PER_USER,
  SAVED_PAGE_LIMIT,
  SOFT_DELETE_RETENTION_DAYS,
} from "@/lib/profile-constants";
import type { ConfirmedIngredient, IngredientCategory } from "@/types/ingredients";
import {
  Step3ApiError,
  type CookingLevel,
  type DietType,
  type PreferredCuisine,
  type SavedRecipeDetail,
  type SavedRecipeSort,
  type SavedRecipesListResponse,
  type SavedRecipeSummary,
  type ScanHistoryItem,
  type UserProfile,
} from "@/types/profile";
import type {
  GeneratedRecipe,
  RecipeCuisine,
  RecipeDifficulty,
  RecipePreferences,
} from "@/types/recipes";

if (typeof window !== "undefined") {
  throw new Error("saved-recipes-repo는 서버에서만 사용할 수 있습니다.");
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

interface ProfileRow {
  id: string;
  nickname: string;
  diet_type: string;
  allergies: string;
  disliked_ingredients: string;
  preferred_cuisines: string;
  default_servings: number;
  cooking_level: string;
  assume_pantry: number;
  save_scan_history: number;
  onboarding_completed: number;
  created_at: string;
  updated_at: string;
}

function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function rowToProfile(row: ProfileRow): UserProfile {
  return {
    id: row.id,
    nickname: row.nickname,
    dietType: row.diet_type as DietType,
    allergies: safeJsonParse<string[]>(row.allergies, []),
    dislikedIngredients: safeJsonParse<string[]>(row.disliked_ingredients, []),
    preferredCuisines: safeJsonParse<PreferredCuisine[]>(row.preferred_cuisines, []),
    defaultServings: Math.min(4, Math.max(1, row.default_servings)) as 1 | 2 | 3 | 4,
    cookingLevel: row.cooking_level as CookingLevel,
    assumePantry: Boolean(row.assume_pantry),
    saveScanHistory: Boolean(row.save_scan_history),
    onboardingCompleted: Boolean(row.onboarding_completed),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const profilePatchSchema = z.object({
  nickname: z.string().trim().min(2).max(20).optional(),
  dietType: z
    .enum(["general", "vegetarian", "vegan", "pescatarian", "low_carb", "other"])
    .optional(),
  allergies: z.array(z.string().trim().min(1).max(30)).max(30).optional(),
  dislikedIngredients: z.array(z.string().trim().min(1).max(30)).max(30).optional(),
  preferredCuisines: z
    .array(z.enum(["korean", "western", "chinese", "japanese", "snack"]))
    .max(5)
    .optional(),
  defaultServings: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
  cookingLevel: z.enum(["beginner", "intermediate", "advanced"]).optional(),
  assumePantry: z.boolean().optional(),
  saveScanHistory: z.boolean().optional(),
  onboardingCompleted: z.boolean().optional(),
});

export type ProfilePatchInput = z.infer<typeof profilePatchSchema>;

export function getProfile(userId: string): UserProfile | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM profiles WHERE id = ?").get(userId) as unknown as
    | ProfileRow
    | undefined;
  return row ? rowToProfile(row) : null;
}

export function updateProfile(userId: string, rawPatch: unknown): UserProfile {
  const parsed = profilePatchSchema.safeParse(rawPatch);
  if (!parsed.success) {
    throw new Step3ApiError("VALIDATION_ERROR", 400, "프로필 입력값이 올바르지 않아요.");
  }
  const current = getProfile(userId);
  if (!current) {
    throw new Step3ApiError("NOT_FOUND", 404, "프로필을 찾을 수 없어요.");
  }

  const patch = parsed.data;
  const dedupe = (arr: string[]) => [...new Set(arr.map((s) => s.trim()).filter(Boolean))];
  const next: UserProfile = {
    ...current,
    nickname: patch.nickname ?? current.nickname,
    dietType: patch.dietType ?? current.dietType,
    allergies: patch.allergies !== undefined ? dedupe(patch.allergies) : current.allergies,
    dislikedIngredients:
      patch.dislikedIngredients !== undefined
        ? dedupe(patch.dislikedIngredients)
        : current.dislikedIngredients,
    preferredCuisines:
      patch.preferredCuisines !== undefined
        ? ([...new Set(patch.preferredCuisines)] as PreferredCuisine[])
        : current.preferredCuisines,
    defaultServings: patch.defaultServings ?? current.defaultServings,
    cookingLevel: patch.cookingLevel ?? current.cookingLevel,
    assumePantry: patch.assumePantry ?? current.assumePantry,
    saveScanHistory: patch.saveScanHistory ?? current.saveScanHistory,
    onboardingCompleted: patch.onboardingCompleted ?? current.onboardingCompleted,
    updatedAt: new Date().toISOString(),
  };

  const db = getDb();
  db.prepare(
    `UPDATE profiles
     SET nickname = ?, diet_type = ?, allergies = ?, disliked_ingredients = ?,
         preferred_cuisines = ?, default_servings = ?, cooking_level = ?,
         assume_pantry = ?, save_scan_history = ?, onboarding_completed = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    next.nickname,
    next.dietType,
    JSON.stringify(next.allergies),
    JSON.stringify(next.dislikedIngredients),
    JSON.stringify(next.preferredCuisines),
    next.defaultServings,
    next.cookingLevel,
    next.assumePantry ? 1 : 0,
    next.saveScanHistory ? 1 : 0,
    next.onboardingCompleted ? 1 : 0,
    next.updatedAt,
    userId,
  );

  return next;
}

// ---------------------------------------------------------------------------
// Saved Recipes
// ---------------------------------------------------------------------------

const recipeIngredientSchema = z.object({
  name: z.string().trim().min(1),
  amount: z.string().trim().min(1),
  type: z.enum(["owned", "pantry", "missing"]),
});

const recipeStepSchema = z.object({
  order: z.number().int().positive(),
  instruction: z.string().trim().min(1),
  timerMinutes: z.number().int().positive().nullable(),
});

export const generatedRecipeSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  tempId: z.string().min(1).optional(),
  title: z.string().trim().min(1).max(120),
  summary: z.string().trim().min(1).max(400),
  cuisine: z.enum(["korean", "western", "chinese", "japanese", "snack", "other"]),
  difficulty: z.enum(["easy", "medium", "hard"]),
  totalTimeMinutes: z.number().int().positive().max(1440),
  servings: z.number().int().positive().max(20),
  estimatedCaloriesPerServing: z.number().int().positive().nullable(),
  ingredients: z.array(recipeIngredientSchema).min(1),
  steps: z.array(recipeStepSchema).min(1),
  substitutions: z
    .array(
      z.object({
        ingredient: z.string().trim().min(1),
        alternative: z.string().trim().min(1),
      }),
    )
    .default([]),
  tips: z.array(z.string().trim().min(1)).default([]),
  matchRate: z.number().optional(),
  missingCount: z.number().optional(),
});

export const createSavedRecipeSchema = z.object({
  recipe: generatedRecipeSchema,
  context: z
    .object({
      sourceIngredients: z
        .array(
          z.object({
            name: z.string().trim().min(1),
            category: z.string(),
            quantity: z.string().nullable(),
            source: z.enum(["ai", "manual"]),
          }),
        )
        .optional(),
      preferences: z.record(z.unknown()).optional(),
      aiModel: z.string().trim().max(120).optional(),
    })
    .optional(),
});

export const updateSavedRecipeSchema = z.object({
  isFavorite: z.boolean().optional(),
  rating: z.number().int().min(1).max(5).nullable().optional(),
  memo: z.string().max(1000).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(20)).max(10).optional(),
  markCooked: z.boolean().optional(),
  restore: z.boolean().optional(),
});

/** PRD 4.4: 버전별 레시피 스키마 업그레이드 읽기 경로 */
export function upgradeRecipeData(raw: unknown, schemaVersion: number): GeneratedRecipe {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (schemaVersion <= 1) {
    const parsed = generatedRecipeSchema.safeParse({ ...obj, schemaVersion: 1 });
    if (parsed.success) {
      const { matchRate, missingCount } = calculateMatchStats(parsed.data.ingredients);
      return {
        ...parsed.data,
        tempId: parsed.data.tempId ?? crypto.randomUUID(),
        matchRate,
        missingCount,
      };
    }
  }
  return obj as unknown as GeneratedRecipe;
}

/** 중복 저장 방지용 content_hash (제목 + 정렬된 재료명 정규화 SHA-256) */
export function computeRecipeContentHash(
  recipe: Pick<GeneratedRecipe, "title" | "ingredients">,
): string {
  const normTitle = recipe.title.trim().toLowerCase().replace(/\s+/g, "");
  const normIngs = [...recipe.ingredients]
    .map((i) => i.name.trim().toLowerCase().replace(/\s+/g, ""))
    .sort()
    .join("|");
  return createHash("sha256").update(`${normTitle}::${normIngs}`).digest("hex");
}

interface SavedRecipeRow {
  id: string;
  user_id: string;
  title: string;
  summary: string;
  cuisine: string;
  difficulty: string;
  total_time_minutes: number;
  servings: number;
  recipe_data: string;
  schema_version: number;
  content_hash: string;
  source_ingredients: string | null;
  preferences_snapshot: string | null;
  ai_model: string | null;
  is_favorite: number;
  rating: number | null;
  memo: string | null;
  tags: string;
  cook_count: number;
  last_cooked_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

function rowToSummary(row: SavedRecipeRow): SavedRecipeSummary {
  const recipeData = safeJsonParse<Partial<GeneratedRecipe>>(row.recipe_data, {});
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    cuisine: row.cuisine as RecipeCuisine,
    difficulty: row.difficulty as RecipeDifficulty,
    totalTimeMinutes: row.total_time_minutes,
    servings: row.servings,
    matchRate: typeof recipeData.matchRate === "number" ? recipeData.matchRate : 0,
    missingCount: typeof recipeData.missingCount === "number" ? recipeData.missingCount : 0,
    isFavorite: Boolean(row.is_favorite),
    rating: row.rating,
    tags: safeJsonParse<string[]>(row.tags, []),
    cookCount: row.cook_count,
    lastCookedAt: row.last_cooked_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToDetail(row: SavedRecipeRow): SavedRecipeDetail {
  const summary = rowToSummary(row);
  const rawRecipe = safeJsonParse<unknown>(row.recipe_data, {});
  const recipeData = upgradeRecipeData(rawRecipe, row.schema_version);
  return {
    ...summary,
    matchRate: recipeData.matchRate,
    missingCount: recipeData.missingCount,
    schemaVersion: row.schema_version,
    recipeData,
    sourceIngredients: safeJsonParse<ConfirmedIngredient[] | null>(row.source_ingredients, null),
    preferencesSnapshot: safeJsonParse<RecipePreferences | null>(row.preferences_snapshot, null),
    aiModel: row.ai_model,
    memo: row.memo,
  };
}

export function purgeExpiredDeletedRecipes(now = Date.now()): number {
  const cutoff = new Date(now - SOFT_DELETE_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const db = getDb();
  const res = db
    .prepare("DELETE FROM saved_recipes WHERE deleted_at IS NOT NULL AND deleted_at < ?")
    .run(cutoff);
  return Number(res.changes ?? 0);
}

export function createSavedRecipe(
  userId: string,
  rawInput: unknown,
  maxLimit = MAX_SAVED_RECIPES_PER_USER,
): SavedRecipeDetail {
  const parsed = createSavedRecipeSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new Step3ApiError("VALIDATION_ERROR", 400, "저장할 레시피 형식이 올바르지 않아요.");
  }

  const db = getDb();
  // 저장 상한 검사 (T3-13)
  const countRow = db
    .prepare("SELECT COUNT(*) as cnt FROM saved_recipes WHERE user_id = ? AND deleted_at IS NULL")
    .get(userId) as { cnt: number };
  if (countRow.cnt >= maxLimit) {
    throw new Step3ApiError(
      "SAVE_LIMIT_EXCEEDED",
      403,
      `최대 ${maxLimit}개까지만 저장할 수 있어요. 불필요한 레시피를 정리한 뒤 다시 시도해 주세요.`,
    );
  }

  // PRD 4.4: 서버에서 matchRate, missingCount 재계산 (클라이언트 값 미신뢰)
  const { matchRate, missingCount } = calculateMatchStats(parsed.data.recipe.ingredients);
  const normalizedRecipe: GeneratedRecipe = {
    ...parsed.data.recipe,
    schemaVersion: 1,
    tempId: parsed.data.recipe.tempId ?? crypto.randomUUID(),
    matchRate,
    missingCount,
  };

  const contentHash = computeRecipeContentHash(normalizedRecipe);
  const dup = db
    .prepare(
      "SELECT id FROM saved_recipes WHERE user_id = ? AND content_hash = ? AND deleted_at IS NULL",
    )
    .get(userId, contentHash) as { id: string } | undefined;

  if (dup) {
    throw new Step3ApiError("ALREADY_SAVED", 409, "이미 저장된 레시피예요.");
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const ctx = parsed.data.context;

  db.prepare(
    `INSERT INTO saved_recipes (
      id, user_id, title, summary, cuisine, difficulty, total_time_minutes, servings,
      recipe_data, schema_version, content_hash, source_ingredients, preferences_snapshot,
      ai_model, is_favorite, rating, memo, tags, cook_count, last_cooked_at, deleted_at,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL, '[]', 0, NULL, NULL, ?, ?)`,
  ).run(
    id,
    userId,
    normalizedRecipe.title,
    normalizedRecipe.summary,
    normalizedRecipe.cuisine,
    normalizedRecipe.difficulty,
    normalizedRecipe.totalTimeMinutes,
    normalizedRecipe.servings,
    JSON.stringify(normalizedRecipe),
    1,
    contentHash,
    ctx?.sourceIngredients ? JSON.stringify(ctx.sourceIngredients) : null,
    ctx?.preferences ? JSON.stringify(ctx.preferences) : null,
    ctx?.aiModel ?? null,
    now,
    now,
  );

  const created = db.prepare("SELECT * FROM saved_recipes WHERE id = ?").get(id) as unknown as SavedRecipeRow;
  return rowToDetail(created);
}

export interface ListSavedRecipesQuery {
  q?: string;
  favorite?: boolean;
  cuisine?: string;
  difficulty?: string;
  maxTime?: number;
  tag?: string;
  minRating?: number;
  sort?: SavedRecipeSort;
  limit?: number;
  cursor?: string;
}

function decodeCursor(cursor?: string): number {
  if (!cursor) return 0;
  try {
    const decoded = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as {
      offset?: number;
    };
    return typeof decoded.offset === "number" && decoded.offset >= 0 ? decoded.offset : 0;
  } catch {
    return 0;
  }
}

function encodeCursor(offset: number): string {
  return Buffer.from(JSON.stringify({ offset }), "utf8").toString("base64url");
}

export function listSavedRecipes(
  userId: string,
  query: ListSavedRecipesQuery = {},
): SavedRecipesListResponse {
  const db = getDb();
  const where: string[] = ["user_id = ?", "deleted_at IS NULL"];
  const params: (string | number)[] = [userId];

  if (query.favorite) {
    where.push("is_favorite = 1");
  }
  if (query.cuisine && query.cuisine !== "all") {
    where.push("cuisine = ?");
    params.push(query.cuisine);
  }
  if (query.difficulty && query.difficulty !== "all") {
    where.push("difficulty = ?");
    params.push(query.difficulty);
  }
  if (typeof query.maxTime === "number" && Number.isFinite(query.maxTime) && query.maxTime > 0) {
    where.push("total_time_minutes <= ?");
    params.push(query.maxTime);
  }
  if (typeof query.minRating === "number" && query.minRating >= 1 && query.minRating <= 5) {
    where.push("rating >= ?");
    params.push(query.minRating);
  }

  let orderBy = "created_at DESC, id DESC";
  if (query.sort === "cooked") {
    orderBy = "CASE WHEN last_cooked_at IS NULL THEN 1 ELSE 0 END, last_cooked_at DESC, created_at DESC";
  } else if (query.sort === "rating") {
    orderBy = "CASE WHEN rating IS NULL THEN 1 ELSE 0 END, rating DESC, created_at DESC";
  } else if (query.sort === "time") {
    orderBy = "total_time_minutes ASC, created_at DESC";
  }

  const rows = db
    .prepare(`SELECT * FROM saved_recipes WHERE ${where.join(" AND ")} ORDER BY ${orderBy}`)
    .all(...params) as unknown as SavedRecipeRow[];

  // 태그 및 검색어(제목/요약/메모/태그/재료명) 필터링
  const qNorm = query.q?.trim().toLowerCase() ?? "";
  const tagNorm = query.tag?.trim().toLowerCase() ?? "";

  const filtered = rows.filter((row) => {
    const tags = safeJsonParse<string[]>(row.tags, []);
    if (tagNorm && !tags.some((t) => t.toLowerCase() === tagNorm)) {
      return false;
    }
    if (qNorm) {
      const recipeData = safeJsonParse<Partial<GeneratedRecipe>>(row.recipe_data, {});
      const ingNames = (recipeData.ingredients ?? []).map((i) => i.name).join(" ");
      const haystack = `${row.title} ${row.summary} ${row.memo ?? ""} ${tags.join(" ")} ${ingNames}`.toLowerCase();
      if (!haystack.includes(qNorm)) return false;
    }
    return true;
  });

  const limit = Math.min(50, Math.max(1, query.limit ?? SAVED_PAGE_LIMIT));
  const offset = decodeCursor(query.cursor);
  const page = filtered.slice(offset, offset + limit);
  const nextCursor = offset + limit < filtered.length ? encodeCursor(offset + limit) : null;

  return {
    items: page.map(rowToSummary),
    nextCursor,
    total: filtered.length,
  };
}

export function getSavedRecipeById(userId: string, id: string): SavedRecipeDetail | null {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM saved_recipes WHERE id = ? AND user_id = ? AND deleted_at IS NULL")
    .get(id, userId) as unknown as SavedRecipeRow | undefined;
  return row ? rowToDetail(row) : null;
}

export function updateSavedRecipe(
  userId: string,
  id: string,
  rawPatch: unknown,
): SavedRecipeDetail {
  const parsed = updateSavedRecipeSchema.safeParse(rawPatch);
  if (!parsed.success) {
    throw new Step3ApiError("VALIDATION_ERROR", 400, "수정할 값이 올바르지 않아요.");
  }

  const db = getDb();
  const patch = parsed.data;

  // restore 요청인 경우 소프트 삭제된 레코드 조회
  const row = db
    .prepare(
      patch.restore
        ? "SELECT * FROM saved_recipes WHERE id = ? AND user_id = ?"
        : "SELECT * FROM saved_recipes WHERE id = ? AND user_id = ? AND deleted_at IS NULL",
    )
    .get(id, userId) as unknown as SavedRecipeRow | undefined;

  if (!row) {
    throw new Step3ApiError("NOT_FOUND", 404, "저장된 레시피를 찾을 수 없어요.");
  }

  const now = new Date().toISOString();

  if (patch.restore) {
    const conflict = db
      .prepare(
        "SELECT id FROM saved_recipes WHERE user_id = ? AND content_hash = ? AND deleted_at IS NULL AND id != ?",
      )
      .get(userId, row.content_hash, id) as { id: string } | undefined;
    if (conflict) {
      throw new Step3ApiError("ALREADY_SAVED", 409, "동일한 레시피가 이미 다시 저장되어 있어요.");
    }
    db.prepare("UPDATE saved_recipes SET deleted_at = NULL, updated_at = ? WHERE id = ? AND user_id = ?").run(
      now,
      id,
      userId,
    );
    const restored = db
      .prepare("SELECT * FROM saved_recipes WHERE id = ? AND user_id = ?")
      .get(id, userId) as unknown as SavedRecipeRow;
    return rowToDetail(restored);
  }

  const isFavorite = patch.isFavorite !== undefined ? (patch.isFavorite ? 1 : 0) : row.is_favorite;
  const rating = patch.rating !== undefined ? patch.rating : row.rating;
  const memo = patch.memo !== undefined ? (patch.memo?.trim() ? patch.memo.trim() : null) : row.memo;
  const tags =
    patch.tags !== undefined
      ? JSON.stringify([...new Set(patch.tags.map((t) => t.trim()).filter(Boolean))].slice(0, 10))
      : row.tags;
  const cookCount = patch.markCooked ? row.cook_count + 1 : row.cook_count;
  const lastCookedAt = patch.markCooked ? now : row.last_cooked_at;

  db.prepare(
    `UPDATE saved_recipes
     SET is_favorite = ?, rating = ?, memo = ?, tags = ?, cook_count = ?, last_cooked_at = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`,
  ).run(isFavorite, rating, memo, tags, cookCount, lastCookedAt, now, id, userId);

  const updated = db
    .prepare("SELECT * FROM saved_recipes WHERE id = ? AND user_id = ?")
    .get(id, userId) as unknown as SavedRecipeRow;
  return rowToDetail(updated);
}

export function softDeleteSavedRecipe(userId: string, id: string): { id: string; deletedAt: string } {
  const db = getDb();
  const now = new Date().toISOString();
  const res = db
    .prepare(
      "UPDATE saved_recipes SET deleted_at = ?, updated_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL",
    )
    .run(now, now, id, userId);

  if (Number(res.changes ?? 0) === 0) {
    throw new Step3ApiError("NOT_FOUND", 404, "삭제할 레시피를 찾을 수 없어요.");
  }

  purgeExpiredDeletedRecipes();
  return { id, deletedAt: now };
}

// ---------------------------------------------------------------------------
// Scan Histories (옵트인 — 원본 이미지 미저장, 재료 텍스트만 저장)
// ---------------------------------------------------------------------------

const scanHistoryInputSchema = z.object({
  ingredients: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(40),
        category: z.string().default("other"),
        quantity: z.string().max(40).nullable().default(null),
        source: z.enum(["ai", "manual"]).default("ai"),
      }),
    )
    .min(1)
    .max(60),
});

interface ScanHistoryRow {
  id: string;
  user_id: string;
  ingredients: string;
  created_at: string;
}

export function listScanHistories(userId: string): ScanHistoryItem[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, user_id, ingredients, created_at
       FROM scan_histories
       WHERE user_id = ?
       ORDER BY created_at DESC, rowid DESC
       LIMIT ?`,
    )
    .all(userId, MAX_SCAN_HISTORIES_PER_USER) as unknown as ScanHistoryRow[];

  return rows.map((row) => ({
    id: row.id,
    ingredients: safeJsonParse<ConfirmedIngredient[]>(row.ingredients, []),
    createdAt: row.created_at,
  }));
}

export function addScanHistory(userId: string, rawInput: unknown): ScanHistoryItem {
  const profile = getProfile(userId);
  if (!profile?.saveScanHistory) {
    throw new Step3ApiError(
      "FORBIDDEN",
      403,
      "스캔 히스토리 저장이 꺼져 있어요. 프로필 설정에서 활성화해 주세요.",
    );
  }
  const parsed = scanHistoryInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new Step3ApiError("VALIDATION_ERROR", 400, "재료 목록이 올바르지 않아요.");
  }

  // 이미지 등 추가 필드는 완전히 제거하고 재료 텍스트만 저장 (PRD 6.2 & T3-14)
  const sanitized: ConfirmedIngredient[] = parsed.data.ingredients.map((item) => ({
    name: item.name,
    category: item.category as IngredientCategory,
    quantity: item.quantity,
    source: item.source,
  }));

  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    "INSERT INTO scan_histories (id, user_id, ingredients, created_at) VALUES (?, ?, ?, ?)",
  ).run(id, userId, JSON.stringify(sanitized), now);

  // 최근 20건 초과분 삭제 (T3-14)
  db.prepare(
    `DELETE FROM scan_histories
     WHERE user_id = ? AND id NOT IN (
       SELECT id FROM scan_histories
       WHERE user_id = ?
       ORDER BY created_at DESC, rowid DESC
       LIMIT ?
     )`,
  ).run(userId, userId, MAX_SCAN_HISTORIES_PER_USER);

  return { id, ingredients: sanitized, createdAt: now };
}

export function clearScanHistories(userId: string): void {
  const db = getDb();
  db.prepare("DELETE FROM scan_histories WHERE user_id = ?").run(userId);
}
