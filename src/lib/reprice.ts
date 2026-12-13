import { buildCreditPacks } from "@/lib/models";
import { getUsdRates, projectRates } from "@/lib/fx";
import { getStripe } from "@/lib/stripe";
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
  const stripe = getStripe();
  const previous = { date: project.fx?.date ?? null, rates: projectRates(project) };

  const rebuilt = buildCreditPacks(
    project.packs.map((p) => p.priceUsd),
    project.creditPriceUsd,
    fx.rates,
    project.geoPppDiscountPercent
  );

  const packs: CreditPack[] = [];
  for (let i = 0; i < project.packs.length; i++) {
    const old = project.packs[i];
    const next = rebuilt[i];
    const price = await stripe.prices.create({
      product: project.stripe.productId,
      currency: "usd",
      unit_amount: Math.round(old.priceUsd * 100),
      nickname: `${project.name} ${old.name} (${old.credits.toLocaleString()} ${project.creditUnitName})`,
      currency_options: {
        eur: { unit_amount: Math.round(next.priceEur * 100) },
        gbp: { unit_amount: Math.round(next.priceGbp * 100) },
        inr: { unit_amount: Math.round(next.priceInr * 100) },
      },
      metadata: {
        railkit_project_slug: project.slug,
        pack_id: old.id,
        credits: String(old.credits),
        fx_date: fx.date,
      },
    });
    packs.push({
      ...old,
      priceEur: next.priceEur,
      priceGbp: next.priceGbp,
      priceInr: next.priceInr,
      stripePriceId: price.id,
    });
  }

  const cents = (usd: number) => (usd * 100).toFixed(8);
  const c = project.creditPriceUsd;
  const metered = await stripe.prices.create({
    product: project.stripe.productId,
    currency: "usd",
    unit_amount_decimal: cents(c),
    recurring: { interval: "month", usage_type: "metered", meter: project.stripe.meterId },
    nickname: `${project.name} metered ${project.creditUnitName}`,
    currency_options: {
      eur: { unit_amount_decimal: cents(c * fx.rates.EUR) },
      gbp: { unit_amount_decimal: cents(c * fx.rates.GBP) },
      inr: { unit_amount_decimal: cents(c * fx.rates.INR) },
    },
    metadata: {
      railkit_project_slug: project.slug,
      price_role: "metered_overage",
      fx_date: fx.date,
    },
  });

  const oldIds = [
    ...project.packs.map((p) => p.stripePriceId).filter((id): id is string => !!id),
    project.stripe.meteredPriceId,
  ].filter(Boolean);

  const updated = updateProjectBySlug(project.slug, (p) => ({
    ...p,
    fx,
    packs,
    stripe: { ...p.stripe, meteredPriceId: metered.id },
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
