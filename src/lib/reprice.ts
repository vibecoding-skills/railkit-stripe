import { buildCreditPacks } from "@/lib/models";
import { createMeteredPrice, createPackPrice } from "@/lib/provision";
import { getUsdRates, projectRates } from "@/lib/fx";
import { stripeFor } from "@/lib/stripe";
import { updateProjectBySlug } from "@/lib/store";
import type { CreditPack, FxRates, Project } from "@/lib/types";

export interface RepriceResult {
  project: Project;
  previous: { date: string | null; rates: FxRates["rates"] };
  current: FxRates;
  archivedPriceIds: string[];
}

/** Largest relative move between the rates a site was priced at and `next`. */
export function fxDriftPercent(prev: FxRates["rates"], next: FxRates["rates"]): number {
  const keys = ["EUR", "GBP", "INR"] as const;
  return Math.max(...keys.map((k) => Math.abs(next[k] / prev[k] - 1) * 100));
}

/**
 * Re-create a website's Stripe prices at today's exchange rates. USD prices and
 * credit amounts stay the same; EUR/GBP/INR follow the live ECB rate. Old prices
 * are archived, so existing subscriptions keep working but new checkouts use the
 * new ones.
 */
export async function repriceProject(project: Project): Promise<RepriceResult> {
  const fx = await getUsdRates();
  const stripe = stripeFor(project);
  const previous = { date: project.fx?.date ?? null, rates: projectRates(project) };

  const rebuilt = buildCreditPacks(
    project.packs.map((p) => p.priceUsd),
    project.creditPriceUsd,
    fx.rates,
    project.geoPppDiscountPercent
  );

  const base = {
    productId: project.stripe.productId,
    slug: project.slug,
    name: project.name,
    creditUnitName: project.creditUnitName,
    fxDate: fx.date,
  };
  const packs: CreditPack[] = [];
  for (let i = 0; i < project.packs.length; i++) {
    const old = project.packs[i];
    const next = rebuilt[i];
    const updated: CreditPack = {
      ...old,
      priceEur: next.priceEur,
      priceGbp: next.priceGbp,
      priceInr: next.priceInr,
      prices: next.prices,
    };
    packs.push({ ...updated, stripePriceId: await createPackPrice(stripe, base, updated) });
  }

  const meteredId = await createMeteredPrice(
    stripe,
    { ...base, meterId: project.stripe.meterId, creditPriceUsd: project.creditPriceUsd },
    fx
  );

  const oldIds = [
    ...project.packs.map((p) => p.stripePriceId).filter((id): id is string => !!id),
    project.stripe.meteredPriceId,
  ].filter(Boolean);

  const updated = updateProjectBySlug(project.slug, (p) => ({
    ...p,
    fx,
    packs,
    stripe: { ...p.stripe, meteredPriceId: meteredId },
  }));
  if (!updated) throw new Error("Website no longer exists.");

  const archivedPriceIds: string[] = [];
  for (const id of oldIds) {
    try {
      await stripe.prices.update(id, { active: false });
      archivedPriceIds.push(id);
    } catch {
      // Already archived or removed; nothing to do.
    }
  }

  return { project: updated, previous, current: fx, archivedPriceIds };
}
