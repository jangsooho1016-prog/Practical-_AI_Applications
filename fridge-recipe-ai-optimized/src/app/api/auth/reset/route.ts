import { NextResponse } from "next/server";
import { z } from "zod";
import {
  confirmPasswordReset,
  createPasswordResetToken,
  resetIpRateLimiter,
} from "@/lib/auth";
import { getClientIp } from "@/lib/http";
import { step3ErrorResponse } from "@/lib/step3-http";
import { Step3ApiError } from "@/types/profile";

export const runtime = "nodejs";

const resetSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("request"),
    email: z.string().trim().email(),
  }),
  z.object({
    action: z.literal("confirm"),
    token: z.string().trim().min(1),
    newPassword: z.string().min(8),
  }),
]);

export async function POST(req: Request) {
  try {
    const rate = resetIpRateLimiter.check(getClientIp(req));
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
    const parsed = resetSchema.safeParse(raw);
    if (!parsed.success) {
      throw new Step3ApiError("VALIDATION_ERROR", 400, "입력값을 다시 확인해 주세요.");
    }

    if (parsed.data.action === "request") {
      const { token } = createPasswordResetToken(parsed.data.email);
      // 개발용 토큰 노출은 명시 플래그(ALLOW_DEV_RESET_TOKEN=true) + 비프로덕션에서만 허용
      const exposeDevToken =
        process.env.ALLOW_DEV_RESET_TOKEN === "true" && process.env.NODE_ENV !== "production";
      return NextResponse.json(
        {
          ok: true,
          message: "가입된 이메일이라면 비밀번호 재설정 안내가 발송되었습니다.",
          ...(exposeDevToken && token ? { devResetToken: token } : {}),
        },
        { status: 200 },
      );
    }

    await confirmPasswordReset(parsed.data.token, parsed.data.newPassword);
    return NextResponse.json(
      { ok: true, message: "비밀번호가 변경되었어요. 새 비밀번호로 로그인해 주세요." },
      { status: 200 },
    );
  } catch (err) {
    return step3ErrorResponse(err);
  }
}
