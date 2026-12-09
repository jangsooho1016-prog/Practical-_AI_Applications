import { NextResponse } from "next/server";
import { Step3ApiError, type Step3ErrorResponse } from "@/types/profile";

export function step3ErrorResponse(err: unknown): NextResponse<Step3ErrorResponse> {
  if (err instanceof Step3ApiError) {
    const body: Step3ErrorResponse = {
      error: {
        code: err.code,
        message: err.message,
        ...(err.retryAfterSec !== undefined ? { retryAfterSec: err.retryAfterSec } : {}),
      },
    };
    const headers: Record<string, string> = {};
    if (err.retryAfterSec !== undefined) headers["Retry-After"] = String(err.retryAfterSec);
    return NextResponse.json(body, { status: err.status, headers });
  }

  console.error("[step3-api] unexpected error:", err instanceof Error ? err.message : "unknown");
  return NextResponse.json(
    { error: { code: "DB_ERROR", message: "요청 처리 중 오류가 발생했어요. 잠시 후 다시 시도해 주세요." } },
    { status: 500 },
  );
}

export function getRequestIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "local";
}
