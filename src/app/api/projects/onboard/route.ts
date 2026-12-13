import crypto from "crypto";
import { NextResponse } from "next/server";
import { AI_MODELS, buildCreditPacks, listPrice } from "@/lib/models";
import { FxUnavailableError, getUsdRates } from "@/lib/fx";
import { fetchWebsiteMetadata, recommendNaming } from "@/lib/onboard";
import { getStripe, isStripeConfigured, stripeDashboardUrl } from "@/lib/stripe";
import { ensureUniqueSlug, listProjectsForOwner, saveProject } from "@/lib/store";
import { getViewer, unauthorized } from "@/lib/auth";
import { projectForViewer } from "@/lib/projectView";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_WEBSITES_PER_ACCOUNT = 20;
import type { CreditPack, ModelPrice, Project } from "@/lib/types";
import { BlockedUrlError } from "@/lib/safeFetch";

export async function POST(req: Request) {
  const viewer = getViewer(req);
  if (!viewer) return unauthorized();
  const ownerId = viewer.user.id;
  if (
    viewer.kind === "user" &&
    listProjectsForOwner(ownerId).length >= MAX_WEBSITES_PER_ACCOUNT
  ) {
    return NextResponse.json(
      { error: `You can connect up to ${MAX_WEBSITES_PER_ACCOUNT} websites per account.` },
      { status: 400 }
    );
  }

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
      creditPriceUsd?: number;
      packPricesUsd?: number[];
      modelPrices?: Record<string, ModelPrice>;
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
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof BlockedUrlError
              ? err.message
              : "Invalid website URL format. Include a domain like example.com.",
        },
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
    const finalModelIds = Array.isArray(body.selectedModelIds)
      ? body.selectedModelIds.filter((id) => validModelSet.has(id))
      : [];
    if (finalModelIds.length === 0) {
      return NextResponse.json({ error: "Choose at least one AI model." }, { status: 400 });
    }

    // Owner-set token costs (pre-filled from provider list prices in the form)
    const modelPrices: Record<string, ModelPrice> = {};
    for (const id of finalModelIds) {
      const given = body.modelPrices?.[id];
      const fallback = listPrice(id)!;
      const inP = Number(given?.inputPer1MUsd ?? fallback.inputPer1MUsd);
      const outP = Number(given?.outputPer1MUsd ?? fallback.outputPer1MUsd);
      if (!(inP >= 0 && outP >= 0 && inP < 10000 && outP < 10000)) {
        return NextResponse.json({ error: `Enter valid token prices for ${id}.` }, { status: 400 });
      }
      modelPrices[id] = { inputPer1MUsd: inP, outputPer1MUsd: outP };
    }

    const creditPriceUsd = Number(body.creditPriceUsd);
    if (!(creditPriceUsd > 0 && creditPriceUsd <= 1)) {
      return NextResponse.json(
        { error: "Credit value must be greater than $0 and at most $1 per credit." },
        { status: 400 }
      );
    }
    const packPricesUsd = Array.isArray(body.packPricesUsd) ? body.packPricesUsd.map(Number) : [];
    if (
      packPricesUsd.length !== 3 ||
      packPricesUsd.some((p) => !(p >= 1 && p <= 10000)) ||
      !(packPricesUsd[0] < packPricesUsd[1] && packPricesUsd[1] < packPricesUsd[2])
    ) {
      return NextResponse.json(
        { error: "Enter three increasing pack prices between $1 and $10,000." },
        { status: 400 }
      );
    }

    // Live exchange rates for EUR / GBP / INR prices
    let fx;
    try {
      fx = await getUsdRates();
    } catch (err) {
      const message = err instanceof FxUnavailableError ? err.message : "Exchange rates unavailable.";
      return NextResponse.json({ error: message }, { status: 503 });
    }

    const naming = await recommendNaming(
      { ...siteMeta, name: projectName, description: projectDescription },
      finalModelIds
    );
    const creditUnitName =
      body.creditUnitName?.trim().slice(0, 32) || naming.creditUnitName || "Credits";
    const packs: CreditPack[] = buildCreditPacks(
      packPricesUsd,
      creditPriceUsd,
      fx.rates,
      geoPppDiscountPercent
    ).map(({ priceInrAfterPpp, ...p }, i) => {
      void priceInrAfterPpp;
      return { ...p, name: naming.packNames?.[i] ?? p.name };
    });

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
    for (const pack of packs) {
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

    // 3d. Metered usage price: one credit = creditPriceUsd, converted at live FX
    const centsDecimal = (usdPerCredit: number) => (usdPerCredit * 100).toFixed(8);
    const meteredPrice = await stripe.prices.create({
      product: product.id,
      currency: "usd",
      unit_amount_decimal: centsDecimal(creditPriceUsd),
      recurring: {
        interval: "month",
        usage_type: "metered",
        meter: meter.id,
      },
      nickname: `${projectName} metered ${creditUnitName}`,
      currency_options: {
        eur: { unit_amount_decimal: centsDecimal(creditPriceUsd * fx.rates.EUR) },
        gbp: { unit_amount_decimal: centsDecimal(creditPriceUsd * fx.rates.GBP) },
        inr: { unit_amount_decimal: centsDecimal(creditPriceUsd * fx.rates.INR) },
      },
      metadata: {
        railkit_project_slug: slug,
        price_role: "metered_overage",
        fx_date: fx.date,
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
      ownerId,
      installation: {},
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
      modelPrices,
      fx,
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
      project: projectForViewer(project, viewer),
      scrapedLive: siteMeta.scrapedLive,
      namingSource: naming.generatedBy,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to onboard website";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
