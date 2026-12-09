import { NextResponse } from "next/server";
import { z } from "zod";
import { buildSessionCookieHeader, createSession, signupIpRateLimiter, signupUser } from "@/lib/auth";
import { getClientIp } from "@/lib/http";
import { getProfile } from "@/lib/saved-recipes-repo";
import { step3ErrorResponse } from "@/lib/step3-http";
import { Step3ApiError } from "@/types/profile";

export const runtime = "nodejs";

const signupSchema = z.object({
  email: z.string().trim().email("올바른 이메일 주소를 입력해 주세요."),
  password: z.string().min(8, "비밀번호는 8자 이상이어야 해요."),
  nickname: z.string().trim().min(2).max(20).optional(),
});

export async function POST(req: Request) {
  try {
    const rate = signupIpRateLimiter.check(getClientIp(req));
    if (!rate.allowed) {
      throw new Step3ApiError(
        "RATE_LIMITED",
        429,
        "요청이 너무 잦아요. 잠시 후 다시 시도해 주세요.",
        rate.retryAfterSec,
      );
    }
    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      throw new Step3ApiError("VALIDATION_ERROR", 400, "요청 형식이 올바르지 않아요.");
    }
    const parsed = signupSchema.safeParse(raw);
    if (!parsed.success) {
      throw new Step3ApiError(
        "VALIDATION_ERROR",
        400,
        parsed.error.issues[0]?.message ?? "입력값을 확인해 주세요.",
      );
    }

    const user = await signupUser(parsed.data.email, parsed.data.password, parsed.data.nickname);
    const session = createSession(user.id);
    const profile = getProfile(user.id);

    return NextResponse.json(
      { user, profile, needsOnboarding: !profile?.onboardingCompleted },
      {
        status: 201,
        headers: { "Set-Cookie": buildSessionCookieHeader(session.token) },
      },
    );
  } catch (err) {
    return step3ErrorResponse(err);
  }
}
