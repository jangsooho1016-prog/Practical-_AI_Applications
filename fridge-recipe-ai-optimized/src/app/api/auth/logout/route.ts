import { NextResponse } from "next/server";
import { buildClearSessionCookieHeader, deleteSessionByRequest } from "@/lib/auth";
import { step3ErrorResponse } from "@/lib/step3-http";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    deleteSessionByRequest(req);
    return NextResponse.json(
      { ok: true },
      { status: 200, headers: { "Set-Cookie": buildClearSessionCookieHeader() } },
    );
  } catch (err) {
    return step3ErrorResponse(err);
  }
}
