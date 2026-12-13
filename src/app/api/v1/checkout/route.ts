import crypto from "crypto";
import { allowedReturnUrl } from "@/lib/returnUrl";
import { corsJson, corsOptions } from "@/lib/cors";
import { canBill, getAppUrl, projectLivemode, stripeFor } from "@/lib/stripe";
import { findProjectCustomer, getProjectBySlug, upsertCustomer } from "@/lib/store";
import type { ProjectCustomer, RegionCode } from "@/lib/types";
import { pingFromBrowser } from "@/lib/installPing";
import { ensureRegionPromo, quote, regionForCountry } from "@/lib/pricing";

const LEGACY_REGION_COUNTRY: Record<RegionCode, string> = { US: "US", EU: "DE", IN: "IN" };

export async function OPTIONS() {
  return corsOptions();
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      projectSlug?: string;
      packId?: string;
      country?: string;
      currency?: string;
      region?: RegionCode;
      userId?: string;
      email?: string;
      name?: string;
      returnUrl?: string;
      /** Opt in to buying this pack again automatically when the balance drops below this many credits. */
      autoTopUpBelow?: number;
      /** Subscribe to a monthly plan instead of buying a pack. */
      planId?: string;
    };

    const project = getProjectBySlug((body.projectSlug || "").trim());
    if (!project) {
      return corsJson({ error: "Project not found. Onboard a website first." }, { status: 404 });
    }
    pingFromBrowser(req, project);
    if (!canBill(project)) {
      return corsJson({ error: "This website has no Stripe account connected." }, { status: 400 });
    }

    const pack = project.packs.find((p) => p.id === body.packId) ?? project.packs[0];
    if (!pack || !pack.stripePriceId) {
      return corsJson({ error: "Selected credit pack is not provisioned on Stripe." }, { status: 400 });
    }

    const country =
      (body.country || "").trim() || (body.region ? LEGACY_REGION_COUNTRY[body.region] : "") || null;
    const q = quote(project, country, body.currency);
    const currency = q.currency;
    const packQuote = q.packs.find((p) => p.id === pack.id)!;

    const emailGiven = (body.email || "").trim();
    const externalUserId = (body.userId || "").trim() || emailGiven;
    if (!externalUserId || (!body.userId?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailGiven))) {
      return corsJson(
        { error: "Sign in to the website first, or enter your email to buy credits." },
        { status: 400 }
      );
    }
    const email = emailGiven.includes("@")
      ? emailGiven
      : externalUserId.includes("@")
        ? externalUserId
        : `${externalUserId.replace(/[^a-zA-Z0-9._-]/g, "") || "user"}@${project.domain}`;
    const buyerName = body.name?.trim() || "";

    const stripe = stripeFor(project);
    const appUrl = getAppUrl(req);
    const livemode = projectLivemode(project);

    // A Stripe customer holds one currency for metered billing, so a new
    // currency means a new customer record.
    let customer: ProjectCustomer | null = findProjectCustomer(project.id, externalUserId);
    if (!customer || customer.currency !== currency) {
      let testClockId: string | undefined;
      if (!livemode) {
        try {
          const clock = await stripe.testHelpers.testClocks.create({
            frozen_time: Math.floor(Date.now() / 1000),
            name: `${project.name} · ${externalUserId} (${currency.toUpperCase()})`.slice(0, 300),
          });
          testClockId = clock.id;
        } catch {
          // Test clocks are optional (restricted keys may not allow them).
        }
      }
      const stripeCustomer = await stripe.customers.create({
        ...(buyerName ? { name: buyerName } : {}),
        email,
        ...(testClockId ? { test_clock: testClockId } : {}),
        metadata: {
          railkit_project_id: project.id,
          railkit_project_slug: project.slug,
          railkit_external_user_id: externalUserId,
          railkit_country: q.country ?? "",
        },
      });
      // Same buyer paying in a new currency keeps their balance and history;
      // only the Stripe customer (which holds one currency) changes.
      const prev = customer;
      customer = {
        ...(prev ?? {}),
        id: prev?.id ?? `cust_${crypto.randomBytes(3).toString("hex")}`,
        projectId: project.id,
        externalUserId,
        email,
        name: buyerName || email,
        region: q.country ?? "",
        country: q.country ?? undefined,
        currency,
        stripeCustomerId: stripeCustomer.id,
        testClockId,
        subscriptionId: undefined,
        autoTopUp: undefined,
        creditsGranted: prev?.creditsGranted ?? 0,
        creditsUsed: prev?.creditsUsed ?? 0,
        totalPaidUsd: prev?.totalPaidUsd ?? 0,
        totalTokenCostUsd: prev?.totalTokenCostUsd ?? 0,
        totalBilledUsd: prev?.totalBilledUsd ?? 0,
        licenseKey: prev?.licenseKey ?? `rk_live_${crypto.randomBytes(14).toString("hex")}`,
        status: prev?.status ?? "active",
        createdAt: prev?.createdAt ?? new Date().toISOString(),
      };
      upsertCustomer(customer);
    }

    const region = regionForCountry(project, q.country);
    const promotionCode = region ? await ensureRegionPromo(stripe, project, region) : null;

    const autoTopUpBelow = Math.floor(Number(body.autoTopUpBelow) || 0);
    const wantsAutoTopUp = autoTopUpBelow > 0 && q.autoTopUpAvailable;

    const returnTo = allowedReturnUrl(body.returnUrl, project.domain, new URL(appUrl).hostname) ?? "";
    const receiptUrl = `${appUrl}/p/${encodeURIComponent(project.slug)}?${
      returnTo ? `return=${encodeURIComponent(returnTo)}&` : ""
    }`;

    const metadata: Record<string, string> = {
      railkit_project_id: project.id,
      railkit_project_slug: project.slug,
      railkit_customer_id: customer.id,
      railkit_pack_id: pack.id,
      railkit_credits: String(pack.credits),
      railkit_country: q.country ?? "",
      // Radar can compare these with the card: Review if ::railkit_country:: != :card_country: and ::railkit_discount_percent:: > 0
      railkit_discount_percent: String(region?.percentOff ?? 0),
      ...(region ? { railkit_region: region.id } : {}),
      ...(wantsAutoTopUp ? { railkit_auto_topup_below: String(autoTopUpBelow) } : {}),
    };

    const plan = body.planId ? project.plans?.find((p) => p.id === body.planId && p.active) : undefined;
    if (body.planId && !plan) {
      return corsJson({ error: "That plan isn't available." }, { status: 400 });
    }
    if (plan) {
      if (customer.plan?.status === "active" && Date.parse(customer.plan.currentPeriodEnd) > Date.now()) {
        return corsJson({ error: `You're already on the ${customer.plan.name} plan.` }, { status: 409 });
      }
      const planMeta = {
        railkit_project_id: project.id,
        railkit_project_slug: project.slug,
        railkit_customer_id: customer.id,
        railkit_plan_id: plan.id,
        railkit_country: q.country ?? "",
        railkit_discount_percent: String(region?.percentOff ?? 0),
      };
      const subSession = await stripe.checkout.sessions.create({
        mode: "subscription",
        customer: customer.stripeCustomerId,
        customer_update: { name: "auto", address: "auto" },
        billing_address_collection: "required",
        currency,
        line_items: [{ price: plan.stripePriceId, quantity: 1 }],
        ...(promotionCode ? { discounts: [{ promotion_code: promotionCode }] } : {}),
        subscription_data: {
          description: `${project.name} — ${plan.name} plan (${plan.monthlyCredits.toLocaleString()} ${project.creditUnitName} a month), AI software service from ${project.domain}`,
          metadata: planMeta,
        },
        metadata: planMeta,
        success_url: `${receiptUrl}session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: returnTo || `${receiptUrl}canceled=1&user=${encodeURIComponent(externalUserId)}`,
      });
      return corsJson({
        url: subSession.url,
        sessionId: subSession.id,
        customerId: customer.id,
        stripeCustomerId: customer.stripeCustomerId,
        currency,
        plan: plan.name,
      });
    }

    // Stripe Tax is not available to India-based accounts, so it stays off.
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer: customer.stripeCustomerId,
      customer_update: { name: "auto", address: "auto" },
      // Required for payments from outside India (export declaration).
      billing_address_collection: "required",
      currency,
      line_items: [{ price: pack.stripePriceId, quantity: 1 }],
      ...(promotionCode ? { discounts: [{ promotion_code: promotionCode }] } : {}),
      payment_intent_data: {
        description: `${project.name} — ${pack.name} (${pack.credits.toLocaleString()} ${project.creditUnitName}), AI software service from ${project.domain}`,
        metadata,
        ...(wantsAutoTopUp ? { setup_future_usage: "off_session" as const } : {}),
      },
      ...(wantsAutoTopUp
        ? {
            custom_text: {
              submit: {
                message: `We'll save your card and buy ${pack.credits.toLocaleString()} ${project.creditUnitName} again whenever your balance drops below ${autoTopUpBelow.toLocaleString()}. You can turn this off any time.`,
              },
            },
          }
        : {}),
      metadata,
      success_url: `${receiptUrl}session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: returnTo || `${receiptUrl}canceled=1&user=${encodeURIComponent(externalUserId)}`,
    });

    return corsJson({
      url: session.url,
      sessionId: session.id,
      customerId: customer.id,
      stripeCustomerId: customer.stripeCustomerId,
      currency,
      amount: packQuote.finalAmount,
      regionalDiscount: q.region,
      autoTopUp: wantsAutoTopUp,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create Stripe Checkout Session";
    return corsJson({ error: message }, { status: 500 });
  }
}
