import { allowedReturnUrl } from "@/lib/returnUrl";
import crypto from "crypto";
import { corsJson, corsOptions } from "@/lib/cors";
import { getAppUrl, getStripe, isStripeConfigured } from "@/lib/stripe";
import {
  findProjectCustomer,
  getProjectBySlug,
  upsertCustomer,
} from "@/lib/store";
import type { ProjectCustomer, RegionCode } from "@/lib/types";
import { pingFromBrowser } from "@/lib/installPing";

const REGION_DEFAULTS: Record<
  RegionCode,
  {
    currency: "usd" | "eur" | "inr";
    defaultName: string;
    address: {
      line1: string;
      city: string;
      state: string;
      postal_code: string;
      country: string;
    };
  }
> = {
  US: {
    currency: "usd",
    defaultName: "Alex Rivera",
    address: {
      line1: "548 Market Street",
      city: "San Francisco",
      state: "CA",
      postal_code: "94104",
      country: "US",
    },
  },
  EU: {
    currency: "eur",
    defaultName: "Elena Weber",
    address: {
      line1: "Friedrichstraße 123",
      city: "Berlin",
      state: "BE",
      postal_code: "10117",
      country: "DE",
    },
  },
  IN: {
    currency: "inr",
    defaultName: "Aarav Sharma",
    address: {
      line1: "100 Feet Road, Indiranagar",
      city: "Bengaluru",
      state: "KA",
      postal_code: "560038",
      country: "IN",
    },
  },
};

export async function OPTIONS() {
  return corsOptions();
}

export async function POST(req: Request) {
  if (!isStripeConfigured()) {
    return corsJson(
      { error: "STRIPE_SECRET_KEY is not configured." },
      { status: 400 }
    );
  }

  try {
    const body = (await req.json()) as {
      projectSlug?: string;
      packId?: string;
      region?: RegionCode;
      userId?: string;
      email?: string;
      name?: string;
      returnUrl?: string;
    };

    const projectSlug = (body.projectSlug || "").trim();
    const project = getProjectBySlug(projectSlug);
    if (project) pingFromBrowser(req, project);
    if (!project) {
      return corsJson(
        { error: "Project not found. Onboard a website first." },
        { status: 404 }
      );
    }

    const pack =
      project.packs.find((p) => p.id === body.packId) ?? project.packs[0];
    if (!pack || !pack.stripePriceId) {
      return corsJson(
        { error: "Selected credit pack is not provisioned on Stripe." },
        { status: 400 }
      );
    }

    const region: RegionCode =
      body.region === "EU" || body.region === "IN" ? body.region : "US";
    const regionConfig = REGION_DEFAULTS[region];

    const shortId = crypto.randomBytes(3).toString("hex");
    const emailGiven = (body.email || "").trim();
    const externalUserId = (body.userId || "").trim() || emailGiven;
    if (!externalUserId || (!body.userId?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailGiven))) {
      // Credits must belong to someone the website can identify.
      return corsJson(
        { error: "Sign in to the website first, or enter your email to buy credits." },
        { status: 400 }
      );
    }
    const email =
      (body.email || "").trim() && (body.email || "").includes("@")
        ? body.email!.trim()
        : externalUserId.includes("@")
          ? externalUserId
          : `${externalUserId.replace(/[^a-zA-Z0-9._-]/g, "") || "user"}@${project.domain}`;
    // Real buyers enter their own name and billing address in Stripe Checkout.
    const buyerName = body.name?.trim() || "";

    const stripe = getStripe();
    const appUrl = getAppUrl(req);

    // Reuse existing customer for this project + externalUserId if currency matches
    let customer: ProjectCustomer | null = findProjectCustomer(
      project.id,
      externalUserId
    );

    if (!customer || customer.currency !== regionConfig.currency) {
      // 1. Create Test Clock so 30-day billing cycle advancement works live
      const testClock = await stripe.testHelpers.testClocks.create({
        frozen_time: Math.floor(Date.now() / 1000),
        name: `${project.name} · ${externalUserId} (${region})`,
      });

      // 2. Create Stripe Customer with India RBI/FEMA export-safe non-IN address for USD/EUR
      const stripeCustomer = await stripe.customers.create({
        ...(buyerName ? { name: buyerName } : {}),
        email,
        test_clock: testClock.id,
        metadata: {
          railkit_project_id: project.id,
          railkit_project_slug: project.slug,
          railkit_external_user_id: externalUserId,
          railkit_region: region,
          export_guardrails: "active",
        },
      });

      customer = {
        id: `cust_${shortId}`,
        projectId: project.id,
        externalUserId,
        email,
        name: buyerName || email,
        region,
        currency: regionConfig.currency,
        stripeCustomerId: stripeCustomer.id,
        testClockId: testClock.id,
        creditsGranted: 0,
        creditsUsed: 0,
        totalPaidUsd: 0,
        totalTokenCostUsd: 0,
        totalBilledUsd: 0,
        licenseKey: `rk_live_${crypto.randomBytes(14).toString("hex")}`,
        status: "active",
        createdAt: new Date().toISOString(),
      };
      upsertCustomer(customer);
    }

    // Payment always lands on RailKit's receipt page (which verifies the session
    // and grants credits); it then offers a link back to the customer's site.
    const returnTo =
      allowedReturnUrl(body.returnUrl, project.domain, new URL(appUrl).hostname) ?? "";
    const receiptUrl = `${appUrl}/p/${encodeURIComponent(project.slug)}?${
      returnTo ? `return=${encodeURIComponent(returnTo)}&` : ""
    }`;

    const exportDescription = `${project.name} — ${pack.name} Pack (${pack.credits.toLocaleString()} ${project.creditUnitName}) — AI Software Export Service (${project.domain})`;

    // NEVER enable automatic_tax on India Stripe Sandbox
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer: customer.stripeCustomerId,
      customer_update: {
        name: "auto",
        address: "auto",
      },
      billing_address_collection: "required",
      currency: regionConfig.currency,
      line_items: [
        {
          price: pack.stripePriceId,
          quantity: 1,
        },
      ],
      ...(region === "IN" && project.stripe.promoCodeId
        ? {
            discounts: [{ promotion_code: project.stripe.promoCodeId }],
          }
        : {}),
      payment_intent_data: {
        description: exportDescription,
        metadata: {
          railkit_project_id: project.id,
          railkit_project_slug: project.slug,
          railkit_customer_id: customer.id,
          railkit_pack_id: pack.id,
          railkit_credits: String(pack.credits),
          railkit_region: region,
        },
      },
      metadata: {
        railkit_project_id: project.id,
        railkit_project_slug: project.slug,
        railkit_customer_id: customer.id,
        railkit_pack_id: pack.id,
        railkit_credits: String(pack.credits),
        railkit_region: region,
      },
      success_url: `${receiptUrl}session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: returnTo || `${receiptUrl}canceled=1&user=${encodeURIComponent(externalUserId)}`,
    });

    return corsJson({
      url: session.url,
      sessionId: session.id,
      customerId: customer.id,
      stripeCustomerId: customer.stripeCustomerId,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Failed to create Stripe Checkout Session";
    return corsJson({ error: message }, { status: 500 });
  }
}
