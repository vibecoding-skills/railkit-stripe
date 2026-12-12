import crypto from "crypto";
import { NextResponse } from "next/server";
import { getStripe, isStripeConfigured, stripeDashboardUrl } from "@/lib/stripe";
import { appendEvent, saveWorkspace } from "@/lib/store";
import type { PricingBlueprint, ProvisionedWorkspace } from "@/lib/types";

export async function POST(req: Request) {
  if (!isStripeConfigured()) {
    return NextResponse.json(
      {
        error:
          "STRIPE_SECRET_KEY is not configured. Add your Stripe Sandbox key to .env.local and restart the dev server.",
      },
      { status: 400 }
    );
  }

  try {
    const body = (await req.json()) as { blueprint: PricingBlueprint };
    const blueprint = body.blueprint;
    if (!blueprint || !blueprint.productName) {
      return NextResponse.json(
        { error: "Missing pricing blueprint." },
        { status: 400 }
      );
    }

    const stripe = getStripe();
    const shortId = crypto.randomBytes(3).toString("hex");
    const slug = blueprint.productName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 18);
    const meterEventName = `rk_${slug || "ai"}_${shortId}`;
    const livemode = process.env.STRIPE_SECRET_KEY!.startsWith("sk_live_");

    // 1. Create Stripe Billing Meter
    const meter = await stripe.billing.meters.create({
      display_name: `${blueprint.productName} — ${blueprint.unitLabel}`,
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

    // 2. Create Main SaaS Product + Top-Up Product
    const product = await stripe.products.create({
      name: `${blueprint.productName} Cloud Platform`,
      description: `${blueprint.tagline} — Global software & AI API export service provisioned via RailKit.`,
      metadata: {
        railkit_managed: "true",
        model_stack: blueprint.modelStack,
        unit_label: blueprint.unitLabel,
      },
    });

    const topupProduct = await stripe.products.create({
      name: `${blueprint.productName} — Prepaid ${blueprint.unitLabel} Pack`,
      description: `Prepaid AI usage credit pack (${blueprint.topupCredits} ${blueprint.unitLabel}) for ${blueprint.productName} API inference.`,
      metadata: {
        railkit_managed: "true",
        pack_type: "credit_topup",
        credits: String(blueprint.topupCredits),
      },
    });

    // 3. Create Multi-Currency Recurring Base Price
    const basePrice = await stripe.prices.create({
      product: product.id,
      currency: "usd",
      unit_amount: Math.round(blueprint.baseMonthlyUsd * 100),
      recurring: { interval: "month" },
      nickname: `${blueprint.productName} Pro Base (Multi-Currency)`,
      currency_options: {
        eur: { unit_amount: Math.round(blueprint.baseMonthlyEur * 100) },
        gbp: { unit_amount: Math.round(blueprint.baseMonthlyGbp * 100) },
        inr: { unit_amount: Math.round(blueprint.baseMonthlyInr * 100) },
      },
    });

    // 4. Create Metered Overage Price attached to Billing Meter (sub-cent precision)
    const meteredPrice = await stripe.prices.create({
      product: product.id,
      currency: "usd",
      unit_amount_decimal: blueprint.meteredRateCentsPerCredit || "1",
      recurring: {
        interval: "month",
        usage_type: "metered",
        meter: meter.id,
      },
      nickname: `${blueprint.productName} Metered ${blueprint.unitLabel}`,
      currency_options: {
        eur: { unit_amount_decimal: "0.92" },
        inr: { unit_amount_decimal: "84" },
      },
    });

    // 5. Create Starter Onboarding Pack Price (one-time multi-currency)
    const starterPrice = await stripe.prices.create({
      product: product.id,
      currency: "usd",
      unit_amount: Math.round(blueprint.starterPackUsd * 100),
      nickname: `${blueprint.productName} Starter + ${blueprint.includedCredits} Credits`,
      currency_options: {
        eur: { unit_amount: Math.round(blueprint.starterPackEur * 100) },
        inr: { unit_amount: Math.round(blueprint.starterPackInr * 100) },
      },
    });

    // 6. Create $10 Credit Top-Up Pack Price (one-time multi-currency)
    const topupPrice = await stripe.prices.create({
      product: topupProduct.id,
      currency: "usd",
      unit_amount: Math.round(blueprint.topupPackUsd * 100),
      nickname: `${blueprint.productName} $10 Top-Up (${blueprint.topupCredits} Credits)`,
      currency_options: {
        eur: { unit_amount: Math.round(blueprint.topupPackUsd * 92) },
        inr: { unit_amount: Math.round(blueprint.topupPackUsd * 8400) },
      },
    });

    // 7. Create Entitlement Features & attach to main product
    const entitlementFeatureIds: Array<{
      key: string;
      name: string;
      featureId: string;
    }> = [];

    for (const ent of blueprint.entitlements.slice(0, 2)) {
      const lookupKey = `${ent.key}_${shortId}`.slice(0, 60);
      const feature = await stripe.entitlements.features.create({
        name: ent.name.slice(0, 80),
        lookup_key: lookupKey,
        metadata: { railkit_managed: "true" },
      });
      await stripe.products.createFeature(product.id, {
        entitlement_feature: feature.id,
      });
      entitlementFeatureIds.push({
        key: lookupKey,
        name: ent.name,
        featureId: feature.id,
      });
    }

    // 8. Create Geo-PPP 40% Coupon & Promotion Code
    const coupon = await stripe.coupons.create({
      percent_off: blueprint.geoPppDiscountPercent || 40,
      duration: "forever",
      name: `Geo-PPP India ${blueprint.geoPppDiscountPercent || 40}% Off (${blueprint.productName})`,
      metadata: {
        railkit_managed: "true",
        region: "IN",
      },
    });

    const promoCodeString = `PPPIN${shortId.toUpperCase()}`;
    const promoCode = await stripe.promotionCodes.create({
      coupon: coupon.id,
      code: promoCodeString,
      metadata: {
        railkit_managed: "true",
        region: "IN",
      },
    });

    // 9. Create Billing Usage Threshold Alert (graceful fallback if unsupported on sandbox)
    let alertId: string | null = null;
    let alertStatus: "active" | "skipped" = "active";
    let alertNote: string | undefined;

    try {
      const alert = await stripe.billing.alerts.create({
        alert_type: "usage_threshold",
        title: `${blueprint.productName} Credit Threshold (${blueprint.alertThresholdCredits} ${blueprint.unitLabel})`,
        usage_threshold: {
          gte: blueprint.alertThresholdCredits || 500,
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
          : "Billing Alert skipped by sandbox account configuration";
    }

    const workspace: ProvisionedWorkspace = {
      id: `ws_${shortId}`,
      createdAt: new Date().toISOString(),
      blueprint,
      stripe: {
        meterId: meter.id,
        meterEventName,
        productId: product.id,
        topupProductId: topupProduct.id,
        basePriceId: basePrice.id,
        meteredPriceId: meteredPrice.id,
        starterPriceId: starterPrice.id,
        topupPriceId: topupPrice.id,
        entitlementFeatureIds,
        couponId: coupon.id,
        promoCodeId: promoCode.id,
        promoCode: promoCodeString,
        alertId,
        alertStatus,
        alertNote,
      },
      dashboardLinks: {
        meter: stripeDashboardUrl(`/meters/${meter.id}`, livemode),
        product: stripeDashboardUrl(`/products/${product.id}`, livemode),
        topupProduct: stripeDashboardUrl(`/products/${topupProduct.id}`, livemode),
        coupon: stripeDashboardUrl(`/coupons/${coupon.id}`, livemode),
        entitlements: stripeDashboardUrl("/products/features", livemode),
        billing: stripeDashboardUrl("/billing/overview", livemode),
      },
    };

    saveWorkspace(workspace);
    appendEvent({
      id: `evt_${crypto.randomBytes(5).toString("hex")}`,
      timestamp: new Date().toISOString(),
      customerId: "system",
      stripeCustomerId: "system",
      action: "checkout",
      creditsConsumed: 0,
      revenueUsd: 0,
      shadowCogsUsd: 0,
      marginPercent: blueprint.targetGrossMarginPercent,
      gatekeeperLatencyMs: 0,
      status: "info",
      summary: `Provisioned ${blueprint.productName} live to Stripe Sandbox (Meter ${meter.id}, Product ${product.id}, Promo ${promoCodeString})`,
    });

    return NextResponse.json({ workspace });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to provision Stripe objects";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
