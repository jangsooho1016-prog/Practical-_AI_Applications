import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth";
import { getProfile, updateProfile } from "@/lib/saved-recipes-repo";
import { step3ErrorResponse } from "@/lib/step3-http";
import { Step3ApiError } from "@/types/profile";

export const runtime = "nodejs";

export async function GET(req: Request) {
  try {
    const user = requireSessionUser(req);
    const profile = getProfile(user.id);
    if (!profile) {
      throw new Step3ApiError("NOT_FOUND", 404, "프로필을 찾을 수 없어요.");
    }
    return NextResponse.json(profile, { status: 200 });
  } catch (err) {
    return step3ErrorResponse(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const user = requireSessionUser(req);
    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      throw new Step3ApiError("VALIDATION_ERROR", 400, "요청 형식이 올바르지 않아요.");
    }
    const updated = updateProfile(user.id, raw);
    return NextResponse.json(updated, { status: 200 });
  } catch (err) {
    return step3ErrorResponse(err);
  }
}
