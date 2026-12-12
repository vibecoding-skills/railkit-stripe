import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const viewer = getViewer(req);
  return NextResponse.json({
    user: viewer?.user ?? null,
    operator: viewer?.kind === "operator",
  });
}
