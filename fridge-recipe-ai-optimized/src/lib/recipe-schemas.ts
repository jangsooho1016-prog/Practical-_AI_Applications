import { z } from "zod";
import {
  RECIPE_MAX_EXCLUDED_INGREDIENT_LENGTH,
  RECIPE_MAX_EXCLUDED_INGREDIENTS,
  RECIPE_MAX_EXTRA_INSTRUCTION_LENGTH,
  RECIPE_MAX_EXTRA_INSTRUCTIONS,
} from "@/lib/recipe-constants";

/**
 * 2단계 레시피 조건(RecipePreferences) 입력 스키마.
 * /api/recipes/generate 요청과 저장 API의 preferences 스냅샷이 공유한다.
 */
export const recipePreferencesSchema = z
  .object({
    maxTimeMinutes: z.union([z.literal(15), z.literal(30), z.literal(60), z.null()]).optional(),
    difficulty: z.enum(["easy", "medium", "any"]).optional(),
    cuisine: z.enum(["korean", "western", "chinese", "japanese", "snack", "any"]).optional(),
    servings: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
    excludedIngredients: z
      .array(z.string().trim().min(1).max(RECIPE_MAX_EXCLUDED_INGREDIENT_LENGTH))
      .max(RECIPE_MAX_EXCLUDED_INGREDIENTS)
      .optional(),
    assumePantry: z.boolean().optional(),
    extraInstructions: z
      .array(z.string().trim().min(1).max(RECIPE_MAX_EXTRA_INSTRUCTION_LENGTH))
      .max(RECIPE_MAX_EXTRA_INSTRUCTIONS)
      .optional(),
  });

