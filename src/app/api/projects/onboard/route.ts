import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  AI_MODELS,
  DEFAULT_CREDIT_PRICE_USD,
  DEFAULT_MODEL_IDS,
} from "@/lib/models";
import { fetchWebsiteMetadata, recommendTokenPricing } from "@/lib/onboard";
import { getStripe, isStripeConfigured, stripeDashboardUrl } from "@/lib/stripe";
import { ensureUniqueSlug, saveProject } from "@/lib/store";
import type { CreditPack, Project } from "@/lib/types";

export async function POST(req: Request) {
  if (!isStripeConfigured()) {
    return NextResponse.json(
      {
        error:
          "STRIPE_SECRET_KEY is not configured. Add your Stripe Sandbox key to .env.local.",
      },
      { status: 400 }
    );
  }

  try {
    const body = (await req.json()) as {
      websiteUrl?: string;
      name?: string;
      description?: string;
      targetMarginPercent?: number;
      selectedModelIds?: string[];
      creditUnitName?: string;
      geoPppDiscountPercent?: number;
    };

    if (!body.websiteUrl || !body.websiteUrl.trim()) {
      return NextResponse.json(
        { error: "Please enter a valid website URL (e.g. https://example.com)." },
        { status: 400 }
      );
    }

    // 1. Scrape website metadata (4s timeout with clean fallback)
    let siteMeta;
    try {
      siteMeta = await fetchWebsiteMetadata(body.websiteUrl);
    } catch {
      return NextResponse.json(
        { error: "Invalid website URL format. Include a domain like example.com." },
        { status: 400 }
      );
    }

    const projectName = body.name?.trim() || siteMeta.name;
    const projectDescription = body.description?.trim() || siteMeta.description;
    const targetMarginPercent = Math.max(
      10,
      Math.min(92, Math.round(Number(body.targetMarginPercent) || 75))
    );
    const geoPppDiscountPercent = Math.max(
      0,
      Math.min(70, Math.round(Number(body.geoPppDiscountPercent ?? 40)))
    );

    const validModelSet = new Set(AI_MODELS.map((m) => m.id));
    const selectedModelIds =
      Array.isArray(body.selectedModelIds) && body.selectedModelIds.length > 0
        ? body.selectedModelIds.filter((id) => validModelSet.has(id))
        : DEFAULT_MODEL_IDS;
    const finalModelIds =
      selectedModelIds.length > 0 ? selectedModelIds : DEFAULT_MODEL_IDS;

    // 2. Compute token valuation & 3 credit packs
    const recommendation = await recommendTokenPricing(
      { ...siteMeta, name: projectName, description: projectDescription },
      finalModelIds,
      targetMarginPercent,
      geoPppDiscountPercent
    );

    const creditUnitName =
      body.creditUnitName?.trim() || recommendation.creditUnitName;
    const creditPriceUsd = DEFAULT_CREDIT_PRICE_USD;

    const slug = ensureUniqueSlug(siteMeta.slug);
    const shortId = crypto.randomBytes(3).toString("hex");
    const meterSlug = slug.replace(/[^a-z0-9]+/g, "_").slice(0, 18) || "site";
    const meterEventName = `rk_${meterSlug}_${shortId}`;

    // 3. Provision real Stripe Sandbox resources
    const stripe = getStripe();
    const livemode = process.env.STRIPE_SECRET_KEY!.startsWith("sk_live_");

    // 3a. Stripe Billing Meter
    const meter = await stripe.billing.meters.create({
      display_name: `${projectName} — ${creditUnitName}`,
      event_name: meterEventName,
      default_aggregation: { formula: "sum" },
      customer_mapping: {
        type: "by_id",
        event_payload_key: "stripe_customer_id",
      },
      value_settings: {
        event_payload_key: "value",
      },
    });

    // 3b. Stripe Product
    const product = await stripe.products.create({
      name: `${projectName} — ${creditUnitName}`,
      description: `${projectDescription} (AI token billing & global software service via RailKit)`,
      metadata: {
        railkit_managed: "true",
        project_slug: slug,
        website_url: siteMeta.websiteUrl,
        domain: siteMeta.domain,
      },
    });

    // 3c. Multi-currency Prices for the 3 Credit Packs
    const provisionedPacks: CreditPack[] = [];
    for (const pack of recommendation.packs) {
      const price = await stripe.prices.create({
        product: product.id,
        currency: "usd",
        unit_amount: Math.round(pack.priceUsd * 100),
        nickname: `${projectName} ${pack.name} (${pack.credits.toLocaleString()} ${creditUnitName})`,
        currency_options: {
          eur: { unit_amount: Math.round(pack.priceEur * 100) },
          gbp: { unit_amount: Math.round(pack.priceGbp * 100) },
          inr: { unit_amount: Math.round(pack.priceInr * 100) },
        },
        metadata: {
          railkit_project_slug: slug,
          pack_id: pack.id,
          credits: String(pack.credits),
        },
      });

      provisionedPacks.push({
        ...pack,
        stripePriceId: price.id,
      });
    }

    // 3d. Metered Overage Price ($0.001/credit = 0.1 cents per credit)
    const meteredPrice = await stripe.prices.create({
      product: product.id,
      currency: "usd",
      unit_amount_decimal: "0.1",
      recurring: {
        interval: "month",
        usage_type: "metered",
        meter: meter.id,
      },
      nickname: `${projectName} Metered ${creditUnitName} ($0.001/credit)`,
      currency_options: {
        eur: { unit_amount_decimal: "0.092" },
        inr: { unit_amount_decimal: "8.4" },
      },
      metadata: {
        railkit_project_slug: slug,
        price_role: "metered_overage",
      },
    });

    // 3e. Geo-PPP Coupon & Promo Code for India
    const coupon = await stripe.coupons.create({
      percent_off: Math.max(1, geoPppDiscountPercent || 40),
      duration: "forever",
      name: `Geo-PPP India ${geoPppDiscountPercent || 40}% Off (${projectName})`,
      metadata: {
        railkit_managed: "true",
        project_slug: slug,
        region: "IN",
      },
    });

    const promoCodeStr = `PPPIN${shortId.toUpperCase()}`;
    const promoCode = await stripe.promotionCodes.create({
      coupon: coupon.id,
      code: promoCodeStr,
      metadata: {
        railkit_managed: "true",
        project_slug: slug,
        region: "IN",
      },
    });

    // 3f. Stripe Billing Usage Threshold Alert (graceful catch if restricted)
    let alertId: string | null = null;
    let alertStatus: "active" | "skipped" = "active";
    let alertNote: string | undefined;

    try {
      const alert = await stripe.billing.alerts.create({
        alert_type: "usage_threshold",
        title: `${projectName} Usage Alert (10,000 ${creditUnitName})`,
        usage_threshold: {
          gte: 10000,
          meter: meter.id,
          recurrence: "one_time",
        },
      });
      alertId = alert.id;
    } catch (alertErr) {
      alertStatus = "skipped";
      alertNote =
        alertErr instanceof Error
          ? alertErr.message
          : "Billing Alert skipped by sandbox configuration";
    }

    const project: Project = {
      id: `proj_${shortId}`,
      slug,
      name: projectName,
      websiteUrl: siteMeta.websiteUrl,
      domain: siteMeta.domain,
      description: projectDescription,
      faviconUrl: siteMeta.faviconUrl,
      apiKey: `rk_proj_${crypto.randomBytes(18).toString("hex")}`,
      createdAt: new Date().toISOString(),
      creditUnitName,
      creditPriceUsd,
      targetMarginPercent,
      selectedModelIds: finalModelIds,
      geoPppDiscountPercent,
      packs: provisionedPacks,
      stripe: {
        meterId: meter.id,
        meterEventName,
        productId: product.id,
        meteredPriceId: meteredPrice.id,
        couponId: coupon.id,
        promoCodeId: promoCode.id,
        promoCode: promoCodeStr,
        alertId,
        alertStatus,
        alertNote,
        dashboardLinks: {
          meter: stripeDashboardUrl(`/meters/${meter.id}`, livemode),
          product: stripeDashboardUrl(`/products/${product.id}`, livemode),
          coupon: stripeDashboardUrl(`/coupons/${coupon.id}`, livemode),
          billing: stripeDashboardUrl("/billing/overview", livemode),
        },
      },
    };

    saveProject(project);

    return NextResponse.json({
      project,
      scrapedLive: siteMeta.scrapedLive,
      pricingSource: recommendation.generatedBy,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to onboard website";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
