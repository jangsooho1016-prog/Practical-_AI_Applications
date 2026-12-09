import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth";
import {
  getSavedRecipeById,
  softDeleteSavedRecipe,
  updateSavedRecipe,
} from "@/lib/saved-recipes-repo";
import { step3ErrorResponse } from "@/lib/step3-http";
import { Step3ApiError } from "@/types/profile";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(req: Request, context: RouteContext) {
  try {
    const user = requireSessionUser(req);
    const { id } = await context.params;
    const detail = getSavedRecipeById(user.id, id);
    if (!detail) {
      throw new Step3ApiError("NOT_FOUND", 404, "저장된 레시피를 찾을 수 없어요.");
    }
    return NextResponse.json(detail, { status: 200 });
  } catch (err) {
    return step3ErrorResponse(err);
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const user = requireSessionUser(req);
    const { id } = await context.params;
    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      throw new Step3ApiError("VALIDATION_ERROR", 400, "요청 형식이 올바르지 않아요.");
    }
    const updated = updateSavedRecipe(user.id, id, raw);
    return NextResponse.json(updated, { status: 200 });
  } catch (err) {
    return step3ErrorResponse(err);
  }
}

export async function DELETE(req: Request, context: RouteContext) {
  try {
    const user = requireSessionUser(req);
    const { id } = await context.params;
    const deleted = softDeleteSavedRecipe(user.id, id);
    return NextResponse.json({ deleted: true, ...deleted }, { status: 200 });
  } catch (err) {
    return step3ErrorResponse(err);
  }
}
