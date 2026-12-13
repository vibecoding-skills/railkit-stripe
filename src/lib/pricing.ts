import type Stripe from "stripe";
import {
  CURRENCIES,
  currencyForCountry,
  DEFAULT_REGIONS,
  isCurrency,
  normalizeCountry,
  toMinor,
} from "@/lib/currency";
import { updateProjectBySlug } from "@/lib/store";
import type { CreditPack, Project, RegionalPrice } from "@/lib/types";

/** Currencies this website's Stripe prices carry. */
export function projectCurrencies(project: Pick<Project, "packs">): string[] {
  const p = project.packs[0];
  if (!p) return ["usd"];
  const have = p.prices ? Object.keys(p.prices) : ["usd", "eur", "gbp", "inr"];
  return CURRENCIES.filter((c) => have.includes(c));
}

/** Currencies buyers of this website may pay in: priced, and turned on by the owner. */
export function offeredCurrencies(project: Pick<Project, "packs" | "enabledCurrencies">): string[] {
  const priced = projectCurrencies(project);
  const on = project.enabledCurrencies;
  if (!on?.length) return priced;
  return priced.filter((c) => c === "usd" || c === "inr" || on.includes(c));
}

export function packAmount(pack: CreditPack, currency: string): number | null {
  const c = currency.toLowerCase();
  if (pack.prices?.[c] != null) return pack.prices[c];
  if (c === "usd") return pack.priceUsd;
  if (c === "eur") return pack.priceEur;
  if (c === "gbp") return pack.priceGbp;
  if (c === "inr") return pack.priceInr;
  return null;
}

/** The website's regional discounts (stored, or the defaults with India at its own %). */
export function projectRegions(project: Project): RegionalPrice[] {
  if (project.regionalPricing?.length) return project.regionalPricing;
  return DEFAULT_REGIONS.map((r) =>
    r.id === "in"
      ? {
          ...r,
          percentOff: project.geoPppDiscountPercent,
          couponId: project.stripe.couponId,
          promoCodeId: project.stripe.promoCodeId,
          couponPercent: Math.max(1, project.geoPppDiscountPercent || 40),
        }
      : { ...r }
  );
}

export function regionForCountry(project: Project, country: string | null): RegionalPrice | null {
  if (!country) return null;
  const r = projectRegions(project).find((x) => x.countries.includes(country));
  return r && r.percentOff > 0 ? r : null;
}

export interface PackQuote {
  id: string;
  name: string;
  credits: number;
  currency: string;
  /** List price in major units. */
  amount: number;
  /** After the regional discount. */
  finalAmount: number;
}

export interface PriceQuote {
  country: string | null;
  currency: string;
  currencies: string[];
  region: { name: string; percentOff: number } | null;
  /** Saved-card top-ups aren't offered on INR: Indian cards need an RBI e-mandate. */
  autoTopUpAvailable: boolean;
  packs: PackQuote[];
  plans: Array<{ id: string; name: string; monthlyCredits: number; currency: string; amount: number; finalAmount: number }>;
}

/** What a buyer in `country` pays, optionally in a currency they picked. */
export function quote(project: Project, countryRaw?: string | null, currencyRaw?: string | null): PriceQuote {
  const country = normalizeCountry(countryRaw);
  const currencies = offeredCurrencies(project);
  let currency = (currencyRaw || "").toLowerCase();
  // Indian buyers must pay in INR (RBI); others may pick any currency we price in.
  if (country === "IN") currency = "inr";
  if (!isCurrency(currency) || !currencies.includes(currency)) {
    const local = currencyForCountry(country);
    currency = currencies.includes(local) ? local : "usd";
  }
  const region = regionForCountry(project, country);
  const pct = region?.percentOff ?? 0;
  const packs = project.packs.map((p) => {
    const amount = packAmount(p, currency) ?? p.priceUsd;
    const finalAmount = Number((amount * (1 - pct / 100)).toFixed(currency === "jpy" ? 0 : 2));
    return { id: p.id, name: p.name, credits: p.credits, currency, amount, finalAmount };
  });
  return {
    country,
    currency,
    currencies,
    region: region ? { name: region.name, percentOff: region.percentOff } : null,
    autoTopUpAvailable: currency !== "inr" && country !== "IN",
    packs,
    plans: (project.plans ?? [])
      .filter((p) => p.active)
      .map((p) => {
        const amount = p.prices[currency] ?? p.priceUsd;
        const cur = p.prices[currency] != null ? currency : "usd";
        const finalAmount = Number((amount * (1 - pct / 100)).toFixed(cur === "jpy" ? 0 : 2));
        return { id: p.id, name: p.name, monthlyCredits: p.monthlyCredits, currency: cur, amount, finalAmount };
      }),
  };
}

/** Stripe promotion code for a region, creating the coupon the first time (or when the % changed). */
export async function ensureRegionPromo(
  stripe: Stripe,
  project: Project,
  region: RegionalPrice
): Promise<string> {
  if (region.promoCodeId && region.couponPercent === region.percentOff) return region.promoCodeId;
  const coupon = await stripe.coupons.create({
    percent_off: region.percentOff,
    duration: "forever",
    name: `${region.name} ${region.percentOff}% off`.slice(0, 40),
    metadata: { railkit_managed: "true", project_slug: project.slug, region: region.id },
  });
  const suffix = Math.random().toString(36).slice(2, 7).toUpperCase();
  const promo = await stripe.promotionCodes.create({
    coupon: coupon.id,
    code: `PPP${region.id.replace(/[^a-z]/gi, "").toUpperCase().slice(0, 6)}${suffix}`,
    metadata: { railkit_managed: "true", project_slug: project.slug, region: region.id },
  });
  const regions = projectRegions(project).map((r) =>
    r.id === region.id
      ? { ...r, couponId: coupon.id, promoCodeId: promo.id, couponPercent: region.percentOff }
      : r
  );
  updateProjectBySlug(project.slug, (p) => ({ ...p, regionalPricing: regions }));
  return promo.id;
}

/** Minor-unit amount of a pack after the regional discount, as Stripe will charge it. */
export function chargedMinor(q: PackQuote): number {
  return toMinor(q.finalAmount, q.currency);
}
