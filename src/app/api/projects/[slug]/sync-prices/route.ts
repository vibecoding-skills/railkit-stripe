import { NextResponse } from "next/server";
import { canAccessProject, forbidden, getViewer, unauthorized } from "@/lib/auth";
import { liveModelPrices } from "@/lib/livePrices";
import { projectModelPrice } from "@/lib/models";
import { getProjectBySlug, updateProjectBySlug } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Update this website's model costs to the providers' current list prices. */
export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const viewer = getViewer(req);
  if (!viewer) return unauthorized();
  const { slug } = await ctx.params;
  const project = getProjectBySlug(slug);
  if (!project || !canAccessProject(viewer, project)) return forbidden();
  let live;
  try {
    live = await liveModelPrices(project.selectedModelIds);
  } catch {
    return NextResponse.json({ error: "The model price catalog is unavailable. Try again shortly." }, { status: 503 });
  }
  const changes = live.map((l) => {
    const before = projectModelPrice(project, l.modelId);
    return {
      modelId: l.modelId,
      before,
      after: l.price,
      changed:
        !!l.price &&
        (!before || before.inputPer1MUsd !== l.price.inputPer1MUsd || before.outputPer1MUsd !== l.price.outputPer1MUsd),
    };
  });
  const syncedAt = new Date().toISOString();
  updateProjectBySlug(project.slug, (p) => ({
    ...p,
    modelPrices: {
      ...(p.modelPrices ?? {}),
      ...Object.fromEntries(live.filter((l) => l.price).map((l) => [l.modelId, l.price!])),
    },
    modelPricesSyncedAt: syncedAt,
  }));
  return NextResponse.json({ changes, syncedAt });
}
