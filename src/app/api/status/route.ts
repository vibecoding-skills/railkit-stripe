import { NextResponse } from "next/server";
import { getStripeAccountStatus } from "@/lib/stripe";
import { computePnlSummary, readState } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const [stripeStatus, state] = await Promise.all([
    getStripeAccountStatus(),
    Promise.resolve(readState()),
  ]);

  const pnl = computePnlSummary(state);

  return NextResponse.json({
    stripe: stripeStatus,
    state,
    pnl,
  });
}
