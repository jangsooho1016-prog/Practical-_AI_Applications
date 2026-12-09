import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth";
import {
  addScanHistory,
  clearScanHistories,
  listScanHistories,
} from "@/lib/saved-recipes-repo";
import { step3ErrorResponse } from "@/lib/step3-http";
import { Step3ApiError } from "@/types/profile";

export const runtime = "nodejs";

export async function GET(req: Request) {
  try {
    const user = requireSessionUser(req);
    const items = listScanHistories(user.id);
    return NextResponse.json({ items }, { status: 200 });
  } catch (err) {
    return step3ErrorResponse(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = requireSessionUser(req);
    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      throw new Step3ApiError("VALIDATION_ERROR", 400, "요청 형식이 올바르지 않아요.");
    }
    const created = addScanHistory(user.id, raw);
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    return step3ErrorResponse(err);
  }
}

export async function DELETE(req: Request) {
  try {
    const user = requireSessionUser(req);
    clearScanHistories(user.id);
    return NextResponse.json({ cleared: true }, { status: 200 });
  } catch (err) {
    return step3ErrorResponse(err);
  }
}
