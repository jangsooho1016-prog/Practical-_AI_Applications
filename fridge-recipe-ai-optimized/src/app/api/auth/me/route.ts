import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getProfile } from "@/lib/saved-recipes-repo";
import { step3ErrorResponse } from "@/lib/step3-http";

export const runtime = "nodejs";

export async function GET(req: Request) {
  try {
    const user = getSessionUser(req);
    if (!user) {
      return NextResponse.json({ user: null, profile: null }, { status: 200 });
    }
    const profile = getProfile(user.id);
    return NextResponse.json({ user, profile }, { status: 200 });
  } catch (err) {
    return step3ErrorResponse(err);
  }
}
