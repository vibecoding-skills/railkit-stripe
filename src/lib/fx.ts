import { readStore, writeStore } from "@/lib/store";
import type { FxRates } from "@/lib/types";
import { FX_CODES, toMinor } from "@/lib/currency";

/**
 * Live USD exchange rates from the European Central Bank's daily reference
 * rates (served by frankfurter.dev). Cached in memory for 6 hours; the last
 * successful snapshot is persisted so a feed outage doesn't break checkout.
 */
const FEED_URL = `https://api.frankfurter.dev/v1/latest?from=USD&to=${FX_CODES.join(",")}`;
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
    if (!FX_CODES.every((c) => r[c] > 0) || !data.date) throw new Error("FX feed incomplete");
    return {
      base: "USD",
      rates: Object.fromEntries(FX_CODES.map((c) => [c, r[c]])) as FxRates["rates"],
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
    if (
      persisted &&
      FX_CODES.every((c) => persisted.rates[c] > 0) &&
      Date.now() - Date.parse(persisted.fetchedAt) < MAX_STALE_MS
    ) {
      memo = persisted;
      return persisted;
    }
    throw new FxUnavailableError();
  }
}

/** Units of `currency` per 1 USD. */
export function rateFor(rates: FxRates["rates"], currency: string): number {
  const c = currency.toUpperCase();
  if (c === "USD") return 1;
  const r = rates[c];
  if (!(r > 0)) throw new Error(`No exchange rate for ${c}`);
  return r;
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
  packs: Array<{
    priceUsd: number;
    priceEur: number;
    priceGbp: number;
    priceInr: number;
    prices?: Record<string, number>;
  }>;
}): FxRates["rates"] {
  if (project.fx) return project.fx.rates;
  const p = project.packs.find((k) => k.priceUsd > 0);
  if (!p) throw new Error("Website has no priced packs to derive exchange rates from.");
  const derived: Record<string, number> = {
    EUR: p.priceEur / p.priceUsd,
    GBP: p.priceGbp / p.priceUsd,
    INR: p.priceInr / p.priceUsd,
  };
  for (const [c, v] of Object.entries(p.prices ?? {})) derived[c.toUpperCase()] = v / p.priceUsd;
  return derived as FxRates["rates"];
}

/** Value of `credits` in the minor unit (cents/paise) of `currency`. */
export function creditsToMinor(
  credits: number,
  creditPriceUsd: number,
  currency: string,
  rates: FxRates["rates"]
): number {
  return Math.max(1, toMinor(credits * creditPriceUsd * rateFor(rates, currency), currency));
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
