import { DIET_EXTRA_INSTRUCTIONS } from "@/lib/recipe-constants";
import type { UserProfile } from "@/types/profile";
import type { DifficultyOption, RecipePreferences } from "@/types/recipes";

function mapCookingLevel(level: UserProfile["cookingLevel"]): DifficultyOption {
  if (level === "beginner") return "easy";
  if (level === "intermediate") return "medium";
  return "any";
}

/**
 * FR-3.4: 프로필 설정을 2단계 RecipePreferences 초기값과 잠금 알레르기 목록으로 변환한다.
 */
export function profileToRecipePreferences(profile: UserProfile): {
  preferences: Partial<RecipePreferences>;
  lockedAllergens: string[];
} {
  const lockedAllergens = [...new Set(profile.allergies.map((s) => s.trim()).filter(Boolean))];
  const disliked = profile.dislikedIngredients.map((s) => s.trim()).filter(Boolean);
  const excludedIngredients = [...new Set([...lockedAllergens, ...disliked])];

  const extraInstructions: string[] = [];
  if (profile.dietType in DIET_EXTRA_INSTRUCTIONS) {
    extraInstructions.push(
      DIET_EXTRA_INSTRUCTIONS[profile.dietType as keyof typeof DIET_EXTRA_INSTRUCTIONS],
    );
  }

  return {
    preferences: {
      servings: profile.defaultServings,
      difficulty: mapCookingLevel(profile.cookingLevel),
      cuisine: profile.preferredCuisines.length === 1 ? profile.preferredCuisines[0] : "any",
      excludedIngredients,
      assumePantry: profile.assumePantry,
      extraInstructions,
    },
    lockedAllergens,
  };
}
