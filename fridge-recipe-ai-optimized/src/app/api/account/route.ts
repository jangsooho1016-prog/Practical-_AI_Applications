import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildClearSessionCookieHeader,
  deleteAccount,
  requireSessionUser,
} from "@/lib/auth";
import { step3ErrorResponse } from "@/lib/step3-http";
import { Step3ApiError } from "@/types/profile";

export const runtime = "nodejs";

const deleteSchema = z.object({
  password: z.string().min(1, "비밀번호를 입력해 주세요."),
});

export async function DELETE(req: Request) {
  try {
    const user = requireSessionUser(req);
    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      throw new Step3ApiError("VALIDATION_ERROR", 400, "비밀번호 확인이 필요해요.");
    }
    const parsed = deleteSchema.safeParse(raw);
    if (!parsed.success) {
      throw new Step3ApiError("VALIDATION_ERROR", 400, "현재 비밀번호를 입력해 주세요.");
    }

    await deleteAccount(user.id, parsed.data.password);
    return NextResponse.json(
      { deleted: true },
      { status: 200, headers: { "Set-Cookie": buildClearSessionCookieHeader() } },
    );
  } catch (err) {
    return step3ErrorResponse(err);
  }
}
