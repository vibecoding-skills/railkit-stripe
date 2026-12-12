import { NextResponse } from "next/server";
import { isAdminProtected, isAdminRequest, maskApiKey } from "@/lib/adminAuth";
import { getStripeAccountStatus } from "@/lib/stripe";
import { readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const isAdmin = isAdminRequest(req);
  const adminProtected = isAdminProtected();

  const [stripeStatus, store] = await Promise.all([
    getStripeAccountStatus(),
    Promise.resolve(readStore()),
  ]);

  const projects = store.projects.map((p) => ({
    ...p,
    apiKey: isAdmin ? p.apiKey : "",
    apiKeyMasked: maskApiKey(p.apiKey),
  }));

  return NextResponse.json({
    stripeStatus,
    projects,
    customers: store.customers,
    usageLogs: store.usageLogs,
    updatedAt: store.updatedAt,
    isAdmin,
    adminProtected,
  });
}
