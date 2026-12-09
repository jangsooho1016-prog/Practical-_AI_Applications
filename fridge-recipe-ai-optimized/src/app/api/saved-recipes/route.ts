import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth";
import { BodyTooLargeError, readJsonBodyWithLimit } from "@/lib/http";
import {
  createSavedRecipe,
  listSavedRecipes,
  SAVED_RECIPE_BODY_MAX_BYTES,
} from "@/lib/saved-recipes-repo";
import { step3ErrorResponse } from "@/lib/step3-http";
import { Step3ApiError, type SavedRecipeSort } from "@/types/profile";

export const runtime = "nodejs";

const VALID_SORTS = new Set<SavedRecipeSort>(["recent", "cooked", "rating", "time"]);

export async function GET(req: Request) {
  try {
    const user = requireSessionUser(req);
    const url = new URL(req.url);
    const sp = url.searchParams;

    const sortParam = sp.get("sort") as SavedRecipeSort | null;
    const maxTimeRaw = sp.get("maxTime");
    const minRatingRaw = sp.get("minRating");
    const limitRaw = sp.get("limit");

    const result = listSavedRecipes(user.id, {
      q: sp.get("q") ?? undefined,
      favorite: sp.get("favorite") === "true",
      cuisine: sp.get("cuisine") ?? undefined,
      difficulty: sp.get("difficulty") ?? undefined,
      maxTime: maxTimeRaw ? Number(maxTimeRaw) : undefined,
      tag: sp.get("tag") ?? undefined,
      minRating: minRatingRaw ? Number(minRatingRaw) : undefined,
      sort: sortParam && VALID_SORTS.has(sortParam) ? sortParam : "recent",
      limit: limitRaw ? Number(limitRaw) : undefined,
      cursor: sp.get("cursor") ?? undefined,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    return step3ErrorResponse(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = requireSessionUser(req);
    let raw: unknown;
    try {
      raw = await readJsonBodyWithLimit(req, SAVED_RECIPE_BODY_MAX_BYTES);
    } catch (err) {
      if (err instanceof BodyTooLargeError) {
        throw new Step3ApiError("VALIDATION_ERROR", 413, "저장할 레시피 데이터가 너무 커요.");
      }
      throw new Step3ApiError("VALIDATION_ERROR", 400, "요청 형식이 올바르지 않아요.");
    }
    const created = createSavedRecipe(user.id, raw);
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return step3ErrorResponse(err);
  }
}
