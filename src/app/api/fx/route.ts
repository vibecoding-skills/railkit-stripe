import { NextResponse } from "next/server";
import { getViewer, unauthorized } from "@/lib/auth";
import { FxUnavailableError, getUsdRates } from "@/lib/fx";

export const dynamic = "force-dynamic";

/** Live USD exchange rates, used to preview pack prices while adding a website. */
export async function GET(req: Request) {
  if (!getViewer(req)) return unauthorized();
  try {
    return NextResponse.json({ fx: await getUsdRates() });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof FxUnavailableError ? err.message : "Exchange rates unavailable." },
      { status: 503 }
    );
  }
}
