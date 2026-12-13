import type Stripe from "stripe";
import { CURRENCIES, toMinor, toMinorDecimal } from "@/lib/currency";
import { stripeDashboardUrl } from "@/lib/stripe";
import type { CreditPack, FxRates, ProjectStripeResources } from "@/lib/types";

type PriceCurrencyOptions = Record<string, { unit_amount?: number; unit_amount_decimal?: string }>;

/** currency_options for a one-off pack price: every currency the pack is priced in. */
export function packCurrencyOptions(prices: Record<string, number>): PriceCurrencyOptions {
  const out: PriceCurrencyOptions = {};
  for (const [c, amount] of Object.entries(prices)) {
    if (c === "usd" || !(amount > 0)) continue;
    out[c] = { unit_amount: toMinor(amount, c) };
  }
  return out;
}

/** currency_options for the metered price: one credit converted at `rates`. */
export function meteredCurrencyOptions(creditPriceUsd: number, rates: FxRates["rates"]): PriceCurrencyOptions {
  const out: PriceCurrencyOptions = {};
  for (const c of CURRENCIES) {
    if (c === "usd") continue;
    const r = rates[c.toUpperCase()];
    if (r > 0) out[c] = { unit_amount_decimal: toMinorDecimal(creditPriceUsd * r, c) };
  }
  return out;
}

export async function createPackPrice(
  stripe: Stripe,
  p: { productId: string; slug: string; name: string; creditUnitName: string; fxDate: string },
  pack: CreditPack
): Promise<string> {
  const prices = pack.prices ?? { usd: pack.priceUsd, eur: pack.priceEur, gbp: pack.priceGbp, inr: pack.priceInr };
  const price = await stripe.prices.create({
    product: p.productId,
    currency: "usd",
    unit_amount: toMinor(pack.priceUsd, "usd"),
    nickname: `${p.name} ${pack.name} (${pack.credits.toLocaleString()} ${p.creditUnitName})`,
    currency_options: packCurrencyOptions(prices),
    metadata: {
      railkit_project_slug: p.slug,
      pack_id: pack.id,
      credits: String(pack.credits),
      fx_date: p.fxDate,
    },
  });
  return price.id;
}

export async function createMeteredPrice(
  stripe: Stripe,
  p: { productId: string; meterId: string; slug: string; name: string; creditUnitName: string; creditPriceUsd: number },
  fx: FxRates
): Promise<string> {
  const price = await stripe.prices.create({
    product: p.productId,
    currency: "usd",
    unit_amount_decimal: toMinorDecimal(p.creditPriceUsd, "usd"),
    recurring: { interval: "month", usage_type: "metered", meter: p.meterId },
    nickname: `${p.name} metered ${p.creditUnitName}`,
    currency_options: meteredCurrencyOptions(p.creditPriceUsd, fx.rates),
    metadata: { railkit_project_slug: p.slug, price_role: "metered_overage", fx_date: fx.date },
  });
  return price.id;
}

export interface ProvisionInput {
  slug: string;
  name: string;
  description: string;
  websiteUrl: string;
  domain: string;
  creditUnitName: string;
  creditPriceUsd: number;
  geoPppDiscountPercent: number;
  packs: CreditPack[];
  fx: FxRates;
  livemode: boolean;
}

/** Create a website's meter, product, prices, India coupon and usage alert in `stripe`. */
export async function provisionStripe(
  stripe: Stripe,
  input: ProvisionInput,
  shortId: string
): Promise<{ resources: ProjectStripeResources; packs: CreditPack[] }> {
  const meterSlug = input.slug.replace(/[^a-z0-9]+/g, "_").slice(0, 18) || "site";
  const meterEventName = `rk_${meterSlug}_${shortId}`;

  const meter = await stripe.billing.meters.create({
    display_name: `${input.name} — ${input.creditUnitName}`,
    event_name: meterEventName,
    default_aggregation: { formula: "sum" },
    customer_mapping: { type: "by_id", event_payload_key: "stripe_customer_id" },
    value_settings: { event_payload_key: "value" },
  });

  const product = await stripe.products.create({
    name: `${input.name} — ${input.creditUnitName}`,
    description: `${input.description} (AI usage credits via Tokentill)`,
    metadata: {
      railkit_managed: "true",
      project_slug: input.slug,
      website_url: input.websiteUrl,
      domain: input.domain,
    },
  });

  const base = {
    productId: product.id,
    slug: input.slug,
    name: input.name,
    creditUnitName: input.creditUnitName,
    fxDate: input.fx.date,
  };
  const packs: CreditPack[] = [];
  for (const pack of input.packs) {
    packs.push({ ...pack, stripePriceId: await createPackPrice(stripe, base, pack) });
  }

  const meteredPriceId = await createMeteredPrice(
    stripe,
    { ...base, meterId: meter.id, creditPriceUsd: input.creditPriceUsd },
    input.fx
  );

  const pct = Math.max(1, input.geoPppDiscountPercent || 40);
  const coupon = await stripe.coupons.create({
    percent_off: pct,
    duration: "forever",
    name: `India ${pct}% off · ${input.name}`.slice(0, 40),
    metadata: { railkit_managed: "true", project_slug: input.slug, region: "in" },
  });
  const promoCode = `PPPIN${shortId.toUpperCase()}`;
  const promo = await stripe.promotionCodes.create({
    coupon: coupon.id,
    code: promoCode,
    metadata: { railkit_managed: "true", project_slug: input.slug, region: "in" },
  });

  let alertId: string | null = null;
  let alertStatus: "active" | "skipped" = "active";
  let alertNote: string | undefined;
  try {
    const alert = await stripe.billing.alerts.create({
      alert_type: "usage_threshold",
      title: `${input.name} usage alert (10,000 ${input.creditUnitName})`,
      usage_threshold: { gte: 10000, meter: meter.id, recurrence: "one_time" },
    });
    alertId = alert.id;
  } catch (err) {
    alertStatus = "skipped";
    alertNote = err instanceof Error ? err.message : "Billing alert not available on this account.";
  }

  return {
    packs,
    resources: {
      meterId: meter.id,
      meterEventName,
      productId: product.id,
      meteredPriceId,
      couponId: coupon.id,
      promoCodeId: promo.id,
      promoCode,
      alertId,
      alertStatus,
      alertNote,
      dashboardLinks: {
        meter: stripeDashboardUrl(`/meters/${meter.id}`, input.livemode),
        product: stripeDashboardUrl(`/products/${product.id}`, input.livemode),
        coupon: stripeDashboardUrl(`/coupons/${coupon.id}`, input.livemode),
        billing: stripeDashboardUrl("/billing/overview", input.livemode),
      },
    },
  };
}
