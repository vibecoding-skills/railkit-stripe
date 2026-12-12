import crypto from "crypto";
import { NextResponse } from "next/server";
import { getAppUrl, getStripe, isStripeConfigured } from "@/lib/stripe";
import { getCustomerById, readState, upsertCustomer } from "@/lib/store";
import type { CustomerRecord, RegionCode } from "@/lib/types";

const REGION_PROFILES: Record<
  RegionCode,
  {
    name: string;
    emailPrefix: string;
    currency: "usd" | "eur" | "inr";
    country: string;
    address: {
      line1: string;
      city: string;
      state: string;
      postal_code: string;
      country: string;
    };
    addressSummary: string;
    exportChecklist: string[];
  }
> = {
  US: {
    name: "Alex Rivera (Acme AI Labs Inc.)",
    emailPrefix: "alex.us",
    currency: "usd",
    country: "US",
    address: {
      line1: "548 Market Street",
      city: "San Francisco",
      state: "CA",
      postal_code: "94104",
      country: "US",
    },
    addressSummary: "San Francisco, CA 94104, US",
    exportChecklist: [
      "Non-INR Export Currency: USD",
      "Foreign Billing Address Verified: US (San Francisco, CA)",
      "Explicit Export Software Service Description Attached",
      "Stripe Tax Disabled (India Account Guardrail Active)",
    ],
  },
  EU: {
    name: "Elena Weber (Nordic Cloud GmbH)",
    emailPrefix: "elena.eu",
    currency: "eur",
    country: "DE",
    address: {
      line1: "Friedrichstraße 123",
      city: "Berlin",
      state: "BE",
      postal_code: "10117",
      country: "DE",
    },
    addressSummary: "Berlin 10117, DE",
    exportChecklist: [
      "Non-INR Export Currency: EUR",
      "Foreign Billing Address Verified: DE (Berlin, EU)",
      "Explicit Export Software Service Description Attached",
      "Stripe Tax Disabled (India Account Guardrail Active)",
    ],
  },
  IN: {
    name: "Aarav Sharma (Bengaluru Labs Pvt Ltd)",
    emailPrefix: "aarav.in",
    currency: "inr",
    country: "IN",
    address: {
      line1: "100 Feet Road, Indiranagar",
      city: "Bengaluru",
      state: "KA",
      postal_code: "560038",
      country: "IN",
    },
    addressSummary: "Bengaluru, KA 560038, IN",
    exportChecklist: [
      "Domestic Currency: INR",
      "Geo-PPP 40% Emerging-Market Promo Auto-Applied",
      "Domestic Billing Address Collected: IN (Bengaluru, KA)",
      "Stripe Tax Disabled (India Account Guardrail Active)",
    ],
  },
};

export async function POST(req: Request) {
  if (!isStripeConfigured()) {
    return NextResponse.json(
      { error: "STRIPE_SECRET_KEY is not configured in .env.local." },
      { status: 400 }
    );
  }

  const state = readState();
  const workspace = state.workspace;
  if (!workspace) {
    return NextResponse.json(
      { error: "Provision a workspace first before starting Stripe Checkout." },
      { status: 400 }
    );
  }

  try {
    const body = (await req.json()) as {
      region?: RegionCode;
      mode?: "initial" | "topup";
      customerId?: string;
      returnPath?: "/demo-app" | "/";
    };

    const mode = body.mode === "topup" ? "topup" : "initial";
    const returnPath = body.returnPath === "/" ? "/" : "/demo-app";
    const appUrl = getAppUrl(req);
    const stripe = getStripe();

    if (mode === "topup") {
      const existing = body.customerId ? getCustomerById(body.customerId) : state.customers[0];
      if (!existing) {
        return NextResponse.json(
          { error: "No active customer found for credit top-up." },
          { status: 404 }
        );
      }

      const description = `${workspace.blueprint.productName} — Prepaid ${workspace.blueprint.topupCredits} ${workspace.blueprint.unitLabel} Top-Up (Software Export Service)`;

      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        customer: existing.stripeCustomerId,
        customer_update: {
          name: "auto",
          address: "auto",
        },
        billing_address_collection: "required",
        currency: existing.currency,
        line_items: [
          {
            price: workspace.stripe.topupPriceId,
            quantity: 1,
          },
        ],
        payment_intent_data: {
          description,
          metadata: {
            railkit_mode: "topup",
            railkit_customer_id: existing.id,
            workspace_id: workspace.id,
          },
        },
        metadata: {
          railkit_mode: "topup",
          railkit_customer_id: existing.id,
          railkit_region: existing.region,
          workspace_id: workspace.id,
        },
        success_url: `${appUrl}${returnPath}?session_id={CHECKOUT_SESSION_ID}&checkout_mode=topup`,
        cancel_url: `${appUrl}${returnPath}?checkout_canceled=1`,
      });

      return NextResponse.json({
        url: session.url,
        sessionId: session.id,
        customerId: existing.id,
        exportComplianceChecklist: existing.exportChecklist,
      });
    }

    // Initial checkout flow
    const region: RegionCode =
      body.region === "EU" || body.region === "IN" ? body.region : "US";
    const profile = REGION_PROFILES[region];
    const shortId = crypto.randomBytes(3).toString("hex");

    // 1. Create Stripe Test Clock so 30-day billing cycle time travel works live
    const testClock = await stripe.testHelpers.testClocks.create({
      frozen_time: Math.floor(Date.now() / 1000),
      name: `RailKit ${region} Buyer (${shortId})`,
    });

    // 2. Create Stripe Customer attached to Test Clock with export-safe name + address
    const stripeCustomer = await stripe.customers.create({
      name: profile.name,
      email: `${profile.emailPrefix}.${shortId}@railkit-demo.dev`,
      address: profile.address,
      test_clock: testClock.id,
      metadata: {
        railkit_region: region,
        railkit_workspace_id: workspace.id,
        export_guardrails: "active",
      },
    });

    const localCustomer: CustomerRecord = {
      id: `cust_${shortId}`,
      stripeCustomerId: stripeCustomer.id,
      testClockId: testClock.id,
      subscriptionId: null,
      name: profile.name,
      email: stripeCustomer.email || `${profile.emailPrefix}@railkit-demo.dev`,
      region,
      currency: profile.currency,
      country: profile.country,
      addressSummary: profile.addressSummary,
      creditsBalance: 0,
      creditsGrantedTotal: 0,
      creditsUsedTotal: 0,
      creditGrantIds: [],
      fulfilledSessionIds: [],
      licenseKeyId: null,
      exportCompliant: true,
      exportChecklist: profile.exportChecklist,
      createdAt: new Date().toISOString(),
    };
    upsertCustomer(localCustomer);

    const exportDescription = `${workspace.blueprint.productName} Starter Access + ${workspace.blueprint.includedCredits} Prepaid ${workspace.blueprint.unitLabel} (SaaS Software Service)`;

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer: stripeCustomer.id,
      customer_update: {
        name: "auto",
        address: "auto",
      },
      billing_address_collection: "required",
      currency: profile.currency,
      line_items: [
        {
          price: workspace.stripe.starterPriceId,
          quantity: 1,
        },
      ],
      ...(region === "IN"
        ? {
            discounts: [{ promotion_code: workspace.stripe.promoCodeId }],
          }
        : {}),
      payment_intent_data: {
        description: exportDescription,
        metadata: {
          railkit_mode: "initial",
          railkit_customer_id: localCustomer.id,
          railkit_region: region,
          workspace_id: workspace.id,
        },
      },
      metadata: {
        railkit_mode: "initial",
        railkit_customer_id: localCustomer.id,
        railkit_region: region,
        workspace_id: workspace.id,
      },
      success_url: `${appUrl}${returnPath}?session_id={CHECKOUT_SESSION_ID}&checkout_mode=initial`,
      cancel_url: `${appUrl}${returnPath}?checkout_canceled=1`,
    });

    return NextResponse.json({
      url: session.url,
      sessionId: session.id,
      customerId: localCustomer.id,
      stripeCustomerId: stripeCustomer.id,
      exportComplianceChecklist: profile.exportChecklist,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create Stripe Checkout Session";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
