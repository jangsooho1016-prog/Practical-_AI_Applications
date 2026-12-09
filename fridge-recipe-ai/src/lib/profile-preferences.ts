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
  if (profile.dietType === "vegetarian") {
    extraInstructions.push("채식 식단(육류·해산물 제외)");
  } else if (profile.dietType === "vegan") {
    extraInstructions.push("비건 식단(모든 동물성 재료 제외)");
  } else if (profile.dietType === "pescatarian") {
    extraInstructions.push("페스코 식단(육류 제외, 해산물 허용)");
  } else if (profile.dietType === "low_carb") {
    extraInstructions.push("저탄수화물 식단 선호");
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
