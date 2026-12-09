import { NextResponse } from "next/server";
import { z } from "zod";
import { authenticateUser, buildSessionCookieHeader, createSession } from "@/lib/auth";
import { getProfile } from "@/lib/saved-recipes-repo";
import { getClientIp } from "@/lib/http";
import { step3ErrorResponse } from "@/lib/step3-http";
import { Step3ApiError } from "@/types/profile";

export const runtime = "nodejs";

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export async function POST(req: Request) {
  try {
    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      throw new Step3ApiError("VALIDATION_ERROR", 400, "요청 형식이 올바르지 않아요.");
    }
    const parsed = loginSchema.safeParse(raw);
    if (!parsed.success) {
      throw new Step3ApiError("VALIDATION_ERROR", 400, "이메일과 비밀번호를 입력해 주세요.");
    }

    const user = await authenticateUser(parsed.data.email, parsed.data.password, getClientIp(req));
    const session = createSession(user.id);
    const profile = getProfile(user.id);

    return NextResponse.json(
      { user, profile, needsOnboarding: !profile?.onboardingCompleted },
      {
        status: 200,
        headers: { "Set-Cookie": buildSessionCookieHeader(session.token) },
      },
    );
  } catch (err) {
    return step3ErrorResponse(err);
  }
}
