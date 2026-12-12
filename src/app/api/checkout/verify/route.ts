import crypto from "crypto";
import { NextResponse } from "next/server";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import {
  appendEvent,
  generateLicenseKey,
  getCustomerById,
  readState,
  recordNexusSale,
  upsertCustomer,
} from "@/lib/store";
import type { RegionCode } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!isStripeConfigured()) {
    return NextResponse.json(
      { error: "STRIPE_SECRET_KEY is not configured." },
      { status: 400 }
    );
  }

  const { searchParams } = new URL(req.url);
  const sessionId = searchParams.get("session_id");
  if (!sessionId) {
    return NextResponse.json(
      { error: "Missing session_id query parameter." },
      { status: 400 }
    );
  }

  try {
    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ["payment_intent", "customer"],
    });

    if (session.payment_status !== "paid") {
      return NextResponse.json(
        {
          verified: false,
          paymentStatus: session.payment_status,
          message: "Checkout session is not paid yet.",
        },
        { status: 202 }
      );
    }

    const state = readState();
    const workspace = state.workspace;
    if (!workspace) {
      return NextResponse.json(
        { error: "No provisioned workspace found." },
        { status: 400 }
      );
    }

    const stripeCustomerId =
      typeof session.customer === "string"
        ? session.customer
        : session.customer?.id || "";

    const localCustomerId = session.metadata?.railkit_customer_id || stripeCustomerId;
    const customer = getCustomerById(localCustomerId) || getCustomerById(stripeCustomerId);

    if (!customer) {
      return NextResponse.json(
        { error: "Customer record not found for checkout session." },
        { status: 404 }
      );
    }

    // Idempotency guard: if already fulfilled, return current customer + license
    if (customer.fulfilledSessionIds.includes(session.id)) {
      const existingLicense = state.licenses.find(
        (l) => l.id === customer.licenseKeyId || l.customerId === customer.id
      );
      return NextResponse.json({
        verified: true,
        alreadyFulfilled: true,
        customer,
        license: existingLicense ?? null,
      });
    }

    const mode = session.metadata?.railkit_mode === "topup" ? "topup" : "initial";
    const currency = (session.currency || customer.currency || "usd").toLowerCase();
    const amountMajor = (session.amount_total || 0) / 100;
    const region: RegionCode =
      (session.metadata?.railkit_region as RegionCode) || customer.region || "US";

    let creditGrantId: string | null = null;
    let grantNote: string | undefined;

    if (mode === "topup") {
      const topupCredits = workspace.blueprint.topupCredits || 1000;
      const grantMinorValue =
        currency === "inr"
          ? Math.round(topupCredits * 84)
          : currency === "eur"
          ? Math.round(topupCredits * 0.92)
          : topupCredits;

      try {
        const grant = await stripe.billing.creditGrants.create({
          customer: customer.stripeCustomerId,
          name: `RailKit Paid Top-Up (${topupCredits} ${workspace.blueprint.unitLabel})`,
          category: "paid",
          priority: 15,
          amount: {
            type: "monetary",
            monetary: {
              value: grantMinorValue,
              currency,
            },
          },
          applicability_config: {
            scope: {
              price_type: "metered",
            },
          },
        });
        creditGrantId = grant.id;
      } catch (grantErr) {
        grantNote =
          grantErr instanceof Error ? grantErr.message : "Credit grant note";
      }

      customer.creditsBalance += topupCredits;
      customer.creditsGrantedTotal += topupCredits;
      customer.fulfilledSessionIds.push(session.id);
      if (creditGrantId) customer.creditGrantIds.push(creditGrantId);
      upsertCustomer(customer);
      recordNexusSale(region, amountMajor);

      appendEvent({
        id: `evt_${crypto.randomBytes(5).toString("hex")}`,
        timestamp: new Date().toISOString(),
        customerId: customer.id,
        stripeCustomerId: customer.stripeCustomerId,
        action: "topup",
        creditsConsumed: 0,
        revenueUsd: currency === "usd" ? amountMajor : Number((amountMajor * 1.0).toFixed(2)),
        shadowCogsUsd: 0,
        marginPercent: 100,
        gatekeeperLatencyMs: 0,
        status: "info",
        summary: `Top-up verified (+${topupCredits} credits)${
          creditGrantId ? ` · Stripe Credit Grant ${creditGrantId}` : ""
        }${grantNote ? ` (${grantNote})` : ""}`,
      });

      const updatedState = readState();
      const license = updatedState.licenses.find(
        (l) => l.id === customer.licenseKeyId || l.customerId === customer.id
      );

      return NextResponse.json({
        verified: true,
        mode: "topup",
        customer,
        license: license ?? null,
        creditGrantId,
      });
    }

    // Initial fulfillment:
    // 1. Issue Stripe Paid Credit Grant (500 credits = $5.00 monetary credit towards metered usage)
    const includedCredits = workspace.blueprint.includedCredits || 500;
    const grantMinorValue =
      currency === "inr"
        ? Math.round(includedCredits * 84)
        : currency === "eur"
        ? Math.round(includedCredits * 0.92)
        : includedCredits;

    try {
      const grant = await stripe.billing.creditGrants.create({
        customer: customer.stripeCustomerId,
        name: `RailKit Starter Credit Grant (${includedCredits} ${workspace.blueprint.unitLabel})`,
        category: "paid",
        priority: 20,
        amount: {
          type: "monetary",
          monetary: {
            value: grantMinorValue,
            currency,
          },
        },
        applicability_config: {
          scope: {
            price_type: "metered",
          },
        },
      });
      creditGrantId = grant.id;
    } catch (grantErr) {
      grantNote =
        grantErr instanceof Error ? grantErr.message : "Credit grant note";
    }

    // 2. Create Metered Subscription on the customer (attached to Test Clock)
    let subscriptionId = customer.subscriptionId;
    if (!subscriptionId) {
      try {
        const sub = await stripe.subscriptions.create({
          customer: customer.stripeCustomerId,
          currency,
          items: [{ price: workspace.stripe.meteredPriceId }],
          billing_mode: { type: "flexible" },
          metadata: {
            railkit_workspace_id: workspace.id,
            railkit_region: region,
          },
        });
        subscriptionId = sub.id;
      } catch {
        // Fallback without billing_mode if account/API version prefers default
        try {
          const sub = await stripe.subscriptions.create({
            customer: customer.stripeCustomerId,
            currency,
            items: [{ price: workspace.stripe.meteredPriceId }],
            metadata: {
              railkit_workspace_id: workspace.id,
              railkit_region: region,
            },
          });
          subscriptionId = sub.id;
        } catch {
          // Keep going gracefully
        }
      }
    }

    // 3. Mint cryptographic License Key (max 2 devices) & store in Stripe Customer metadata
    const license = generateLicenseKey(
      customer.id,
      customer.stripeCustomerId,
      2
    );

    try {
      await stripe.customers.update(customer.stripeCustomerId, {
        metadata: {
          railkit_region: region,
          railkit_workspace_id: workspace.id,
          railkit_license_key: license.key,
          export_guardrails: "active",
        },
      });
    } catch {
      // Non-fatal metadata update
    }

    customer.subscriptionId = subscriptionId;
    customer.creditsBalance += includedCredits;
    customer.creditsGrantedTotal += includedCredits;
    customer.licenseKeyId = license.id;
    customer.fulfilledSessionIds.push(session.id);
    if (creditGrantId) customer.creditGrantIds.push(creditGrantId);

    upsertCustomer(customer);
    recordNexusSale(region, amountMajor);

    appendEvent({
      id: `evt_${crypto.randomBytes(5).toString("hex")}`,
      timestamp: new Date().toISOString(),
      customerId: customer.id,
      stripeCustomerId: customer.stripeCustomerId,
      action: "checkout",
      creditsConsumed: 0,
      revenueUsd: currency === "usd" ? amountMajor : Number(amountMajor.toFixed(2)),
      shadowCogsUsd: 0,
      marginPercent: 100,
      gatekeeperLatencyMs: 0,
      status: "info",
      summary: `Checkout verified (${region} · ${currency.toUpperCase()} ${amountMajor.toFixed(
        2
      )}) · Minted ${license.key.slice(0, 14)}… · +${includedCredits} credits${
        creditGrantId ? ` · Grant ${creditGrantId}` : ""
      }${grantNote ? ` (${grantNote})` : ""}`,
    });

    return NextResponse.json({
      verified: true,
      mode: "initial",
      customer,
      license,
      creditGrantId,
      subscriptionId,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to verify Checkout Session";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
