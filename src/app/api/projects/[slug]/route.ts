import { NextResponse } from "next/server";
import { canAccessProject, forbidden, getViewer, readOnlyFor, readOnlyResponse, unauthorized } from "@/lib/auth";
import { AI_MODELS, CUSTOM_MODEL_ID } from "@/lib/models";
import type { ModelPrice } from "@/lib/types";
import { projectForViewer } from "@/lib/projectView";
import { projectRegions } from "@/lib/pricing";
import { isCurrency } from "@/lib/currency";
import { deleteProjectBySlug, getProjectBySlug, updateProjectBySlug } from "@/lib/store";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ slug: string }> };

async function authorize(req: Request, ctx: Ctx) {
  const viewer = getViewer(req);
  if (!viewer) return { error: unauthorized() } as const;
  const { slug } = await ctx.params;
  const project = getProjectBySlug(slug);
  if (!project || !canAccessProject(viewer, project)) return { error: forbidden() } as const;
  return { viewer, project } as const;
}

export async function GET(req: Request, ctx: Ctx) {
  const auth = await authorize(req, ctx);
  if ("error" in auth) return auth.error;
  return NextResponse.json({ project: projectForViewer(auth.project, auth.viewer) });
}

export async function PATCH(req: Request, ctx: Ctx) {
  const auth = await authorize(req, ctx);
  if ("error" in auth) return auth.error;

  let body: {
    name?: unknown;
    description?: unknown;
    targetMarginPercent?: unknown;
    selectedModelIds?: unknown;
    creditUnitName?: unknown;
    geoPppDiscountPercent?: unknown;
    modelPrices?: unknown;
    regionalPricing?: unknown;
    enabledCurrencies?: unknown;
    maxCreditsPerUserPerHour?: unknown;
    trialCredits?: unknown;
    trialExpiryDays?: unknown;
    trialMaxPerDay?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const validModels = new Set(AI_MODELS.map((m) => m.id));
  const updated = updateProjectBySlug(auth.project.slug, (project) => {
    const next = { ...project };
    if (typeof body.name === "string" && body.name.trim()) {
      next.name = body.name.trim().slice(0, 60);
    }
    if (typeof body.description === "string") {
      next.description = body.description.trim().slice(0, 200);
    }
    if (typeof body.targetMarginPercent === "number") {
      next.targetMarginPercent = Math.max(10, Math.min(92, Math.round(body.targetMarginPercent)));
    }
    if (body.modelPrices && typeof body.modelPrices === "object") {
      const next_prices: Record<string, ModelPrice> = { ...(project.modelPrices ?? {}) };
      for (const [id, raw] of Object.entries(body.modelPrices as Record<string, unknown>)) {
        if (!(validModels.has(id) || CUSTOM_MODEL_ID.test(id)) || !raw || typeof raw !== "object") continue;
        const r = raw as { inputPer1MUsd?: unknown; outputPer1MUsd?: unknown };
        const inP = Number(r.inputPer1MUsd);
        const outP = Number(r.outputPer1MUsd);
        if (inP >= 0 && outP >= 0 && inP < 10000 && outP < 10000) {
          next_prices[id] = { inputPer1MUsd: inP, outputPer1MUsd: outP };
        }
      }
      next.modelPrices = next_prices;
    }
    if (Array.isArray(body.selectedModelIds)) {
      const filtered = body.selectedModelIds.filter(
        (id): id is string =>
          typeof id === "string" && (validModels.has(id) || (CUSTOM_MODEL_ID.test(id) && !!next.modelPrices?.[id]))
      );
      if (filtered.length > 0) next.selectedModelIds = filtered;
    }
    if (Array.isArray(body.regionalPricing)) {
      const wanted = new Map<string, number>();
      for (const r of body.regionalPricing as Array<{ id?: unknown; percentOff?: unknown }>) {
        const pct = Number(r?.percentOff);
        if (typeof r?.id === "string" && pct >= 0 && pct <= 70) wanted.set(r.id, Math.round(pct));
      }
      next.regionalPricing = projectRegions(project).map((r) =>
        wanted.has(r.id) ? { ...r, percentOff: wanted.get(r.id)! } : r
      );
      const india = next.regionalPricing.find((r) => r.id === "in");
      if (india) next.geoPppDiscountPercent = india.percentOff;
    }
    if (Array.isArray(body.enabledCurrencies)) {
      const on = body.enabledCurrencies.filter((c): c is string => typeof c === "string" && isCurrency(c)).map((c) => c.toLowerCase());
      next.enabledCurrencies = [...new Set(["usd", "inr", ...on])];
    }
    const int = (v: unknown, min: number, max: number) => {
      const n = Math.floor(Number(v));
      return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
    };
    if (body.trialCredits !== undefined) next.trialCredits = int(body.trialCredits, 0, 10_000_000) ?? next.trialCredits;
    if (body.trialExpiryDays !== undefined) next.trialExpiryDays = int(body.trialExpiryDays, 1, 365) ?? next.trialExpiryDays;
    if (body.trialMaxPerDay !== undefined) next.trialMaxPerDay = int(body.trialMaxPerDay, 0, 1_000_000) ?? next.trialMaxPerDay;
    if (body.maxCreditsPerUserPerHour !== undefined) {
      const cap = Math.floor(Number(body.maxCreditsPerUserPerHour));
      if (cap >= 0 && cap <= 1e9) next.maxCreditsPerUserPerHour = cap;
    }
    if (typeof body.creditUnitName === "string" && body.creditUnitName.trim()) {
      next.creditUnitName = body.creditUnitName.trim().slice(0, 32);
    }
    return next;
  });

  if (!updated) return forbidden();
  return NextResponse.json({ project: projectForViewer(updated, auth.viewer) });
}

export async function DELETE(req: Request, ctx: Ctx) {
  const auth = await authorize(req, ctx);
  if ("error" in auth) return auth.error;
  if (readOnlyFor(auth.viewer, auth.project)) return readOnlyResponse();
  deleteProjectBySlug(auth.project.slug);
  return NextResponse.json({ deleted: true, slug: auth.project.slug });
}
