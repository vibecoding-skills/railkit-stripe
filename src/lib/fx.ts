import { readStore, writeStore } from "@/lib/store";
import type { FxRates } from "@/lib/types";

/**
 * Live USD exchange rates from the European Central Bank's daily reference
 * rates (served by frankfurter.dev). Cached in memory for 6 hours; the last
 * successful snapshot is persisted so a feed outage doesn't break checkout.
 */
const FEED_URL = "https://api.frankfurter.dev/v1/latest?from=USD&to=EUR,GBP,INR";
const CACHE_MS = 6 * 60 * 60 * 1000;
const MAX_STALE_MS = 7 * 24 * 60 * 60 * 1000;

let memo: FxRates | null = null;

export class FxUnavailableError extends Error {
  constructor() {
    super("Exchange rates are temporarily unavailable. Try again in a few minutes.");
  }
}

async function fetchFeed(): Promise<FxRates> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(FEED_URL, { signal: controller.signal, redirect: "follow" });
    if (!res.ok) throw new Error(`FX feed HTTP ${res.status}`);
    const data = (await res.json()) as { date?: string; rates?: Record<string, number> };
    const r = data.rates ?? {};
    if (!(r.EUR > 0 && r.GBP > 0 && r.INR > 0) || !data.date) throw new Error("FX feed incomplete");
    return {
      base: "USD",
      rates: { EUR: r.EUR, GBP: r.GBP, INR: r.INR },
      date: data.date,
      source: "European Central Bank reference rates",
      fetchedAt: new Date().toISOString(),
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function getUsdRates(): Promise<FxRates> {
  if (memo && Date.now() - Date.parse(memo.fetchedAt) < CACHE_MS) return memo;
  try {
    memo = await fetchFeed();
    const store = readStore();
    store.fxRates = memo;
    writeStore(store);
    return memo;
  } catch {
    const persisted = memo ?? readStore().fxRates ?? null;
    if (persisted && Date.now() - Date.parse(persisted.fetchedAt) < MAX_STALE_MS) {
      memo = persisted;
      return persisted;
    }
    throw new FxUnavailableError();
  }
}

export type Currency = "usd" | "eur" | "gbp" | "inr";

/** Units of `currency` per 1 USD. */
export function rateFor(rates: FxRates["rates"], currency: string): number {
  switch (currency.toLowerCase()) {
    case "usd":
      return 1;
    case "eur":
      return rates.EUR;
    case "gbp":
      return rates.GBP;
    case "inr":
      return rates.INR;
    default:
      throw new Error(`Unsupported currency: ${currency}`);
  }
}

export function toUsd(amount: number, currency: string, rates: FxRates["rates"]): number {
  return Number((amount / rateFor(rates, currency)).toFixed(2));
}

/**
 * Rates a website's Stripe prices were created with. Older websites (created
 * before rates were stored) have them derived from their own pack prices.
 */
export function projectRates(project: {
  fx?: FxRates;
  packs: Array<{ priceUsd: number; priceEur: number; priceGbp: number; priceInr: number }>;
}): FxRates["rates"] {
  if (project.fx) return project.fx.rates;
  const p = project.packs.find((k) => k.priceUsd > 0);
  if (!p) throw new Error("Website has no priced packs to derive exchange rates from.");
  return { EUR: p.priceEur / p.priceUsd, GBP: p.priceGbp / p.priceUsd, INR: p.priceInr / p.priceUsd };
}

/** Value of `credits` in the minor unit (cents/paise) of `currency`. */
export function creditsToMinor(
  credits: number,
  creditPriceUsd: number,
  currency: string,
  rates: FxRates["rates"]
): number {
  return Math.max(1, Math.round(credits * creditPriceUsd * rateFor(rates, currency) * 100));
}

/** Convert a payment to USD for reporting, at today's rates (falls back to the website's). */
export async function paymentToUsd(
  amountMajor: number,
  currency: string,
  fallbackRates: FxRates["rates"]
): Promise<number> {
  if (currency.toLowerCase() === "usd") return amountMajor;
  try {
    return toUsd(amountMajor, currency, (await getUsdRates()).rates);
  } catch {
    return toUsd(amountMajor, currency, fallbackRates);
  }
}
