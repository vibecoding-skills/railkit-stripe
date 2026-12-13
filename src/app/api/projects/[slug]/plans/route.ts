import { NextResponse } from "next/server";
import { canAccessProject, forbidden, getViewer, unauthorized } from "@/lib/auth";
import { FxUnavailableError } from "@/lib/fx";
import { archivePlan, createPlan } from "@/lib/plans";
import { getProjectBySlug } from "@/lib/store";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ slug: string }> };

async function load(req: Request, ctx: Ctx) {
  const viewer = getViewer(req);
  if (!viewer) return { error: unauthorized() } as const;
  const { slug } = await ctx.params;
  const project = getProjectBySlug(slug);
  if (!project || !canAccessProject(viewer, project)) return { error: forbidden() } as const;
  return { viewer, project } as const;
}

/** Create a monthly plan. Body: { name, priceUsd, monthlyCredits } */
export async function POST(req: Request, ctx: Ctx) {
  const auth = await load(req, ctx);
  if ("error" in auth) return auth.error;
  let body: { name?: unknown; priceUsd?: unknown; monthlyCredits?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 30) : "";
  const priceUsd = Number(body.priceUsd);
  const monthlyCredits = Math.floor(Number(body.monthlyCredits));
  if (!name || !(priceUsd >= 1 && priceUsd <= 10000) || !(monthlyCredits >= 1 && monthlyCredits <= 1e9)) {
    return NextResponse.json(
      { error: "Enter a name, a price between $1 and $10,000, and the credits included each month." },
      { status: 400 }
    );
  }
  if ((auth.project.plans ?? []).filter((p) => p.active).length >= 4) {
    return NextResponse.json({ error: "Up to 4 active plans per website." }, { status: 400 });
  }
  try {
    const plan = await createPlan(auth.project, { name, priceUsd: Number(priceUsd.toFixed(2)), monthlyCredits });
    return NextResponse.json({ plan });
  } catch (err) {
    if (err instanceof FxUnavailableError) return NextResponse.json({ error: err.message }, { status: 503 });
    return NextResponse.json({ error: err instanceof Error ? err.message : "Could not create the plan." }, { status: 500 });
  }
}

/** Archive a plan: ?planId=… (existing subscribers keep it until they cancel). */
export async function DELETE(req: Request, ctx: Ctx) {
  const auth = await load(req, ctx);
  if ("error" in auth) return auth.error;
  const planId = new URL(req.url).searchParams.get("planId") || "";
  const ok = await archivePlan(auth.project, planId);
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Plan not found." }, { status: 404 });
}
