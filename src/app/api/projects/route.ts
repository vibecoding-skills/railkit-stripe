import { NextResponse } from "next/server";
import { getViewer, unauthorized } from "@/lib/auth";
import { projectForViewer } from "@/lib/projectView";
import { getStripeAccountStatus } from "@/lib/stripe";
import { listProjectsForOwner, readStore } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Websites, customers and usage for the signed-in account only. */
export async function GET(req: Request) {
  const viewer = getViewer(req);
  if (!viewer) return unauthorized();

  const projects = listProjectsForOwner(viewer.kind === "operator" ? null : viewer.user.id);
  const ids = new Set(projects.map((p) => p.id));
  const store = readStore();
  const stripeStatus = await getStripeAccountStatus();

  return NextResponse.json({
    user: viewer.user,
    operator: viewer.kind === "operator",
    stripeStatus,
    projects: projects.map((p) => projectForViewer(p, viewer)),
    customers: store.customers.filter((c) => ids.has(c.projectId)),
    usageLogs: store.usageLogs.filter((l) => ids.has(l.projectId)),
  });
}
