import { NextResponse } from "next/server";
import { canAccessProject, forbidden, getViewer, unauthorized } from "@/lib/auth";
import { FxUnavailableError } from "@/lib/fx";
import { projectForViewer } from "@/lib/projectView";
import { fxDriftPercent, repriceProject } from "@/lib/reprice";
import { isStripeConfigured } from "@/lib/stripe";
import { getProjectBySlug } from "@/lib/store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const viewer = getViewer(req);
  if (!viewer) return unauthorized();
  const { slug } = await ctx.params;
  const project = getProjectBySlug(slug);
  if (!project || !canAccessProject(viewer, project)) return forbidden();
  if (!isStripeConfigured()) {
    return NextResponse.json({ error: "Stripe is not configured." }, { status: 400 });
  }
  try {
    const r = await repriceProject(project);
    return NextResponse.json({
      project: projectForViewer(r.project, viewer),
      fxDate: r.current.date,
      previousFxDate: r.previous.date,
      driftPercent: Number(fxDriftPercent(r.previous.rates, r.current.rates).toFixed(2)),
      archivedPrices: r.archivedPriceIds.length,
    });
  } catch (err) {
    if (err instanceof FxUnavailableError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not update prices." },
      { status: 500 }
    );
  }
}
