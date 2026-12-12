import { NextResponse } from "next/server";
import { getStripeAccountStatus } from "@/lib/stripe";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const [stripeStatus, store] = await Promise.all([
    getStripeAccountStatus(),
    Promise.resolve(readStore()),
  ]);

  return NextResponse.json({
    stripeStatus,
    projects: store.projects,
    customers: store.customers,
    usageLogs: store.usageLogs,
    updatedAt: store.updatedAt,
  });
}
