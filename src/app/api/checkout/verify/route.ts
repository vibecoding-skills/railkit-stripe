import crypto from "crypto";
import { NextResponse } from "next/server";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import {
  getCustomerById,
  getProjectById,
  isSessionProcessed,
  markSessionProcessed,
  upsertCustomer,
} from "@/lib/store";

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

    const projectId = session.metadata?.railkit_project_id || "";
    const localCustomerId = session.metadata?.railkit_customer_id || "";
    const stripeCustomerId =
      typeof session.customer === "string"
        ? session.customer
        : session.customer?.id || "";

    const project = getProjectById(projectId);
    const customer =
      getCustomerById(localCustomerId) || getCustomerById(stripeCustomerId);

    if (!project || !customer) {
      return NextResponse.json(
        { error: "Project or customer record not found for checkout session." },
        { status: 404 }
      );
    }

    const packId = session.metadata?.railkit_pack_id || "";
    const pack =
      project.packs.find((p) => p.id === packId) ?? project.packs[0];
    const creditsToGrant =
      Number(session.metadata?.railkit_credits) || pack?.credits || 10000;

    // Idempotency guard
    if (isSessionProcessed(session.id)) {
      return NextResponse.json({
        verified: true,
        alreadyFulfilled: true,
        projectSlug: project.slug,
        packName: pack?.name ?? "Credit Pack",
        creditsGrantedNow: creditsToGrant,
        customer,
      });
    }

    const currency = (
      session.currency ||
      customer.currency ||
      "usd"
    ).toLowerCase();
    const amountPaidMajor = (session.amount_total || 0) / 100;
    const paidUsd =
      currency === "usd"
        ? amountPaidMajor
        : currency === "eur"
          ? Number((amountPaidMajor / 0.92).toFixed(2))
          : Number((amountPaidMajor / 84).toFixed(2));

    // 1. Issue Stripe Paid Credit Grant towards metered usage
    const grantMinorValue =
      currency === "inr"
        ? Math.round(creditsToGrant * 8.4)
        : currency === "eur"
          ? Math.round(creditsToGrant * 0.092)
          : Math.round(creditsToGrant * 0.1);

    let creditGrantId: string | null = null;
    try {
      const grant = await stripe.billing.creditGrants.create({
        customer: customer.stripeCustomerId,
        name: `${project.name} — ${pack?.name ?? "Credit Pack"} (${creditsToGrant.toLocaleString()} ${project.creditUnitName})`,
        category: "paid",
        priority: 20,
        amount: {
          type: "monetary",
          monetary: {
            value: Math.max(100, grantMinorValue),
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
    } catch {
      // Non-fatal if sandbox rejects grant currency mismatch
    }

    // 2. Ensure customer has an active metered subscription on the project's meter
    let subscriptionId = customer.subscriptionId;
    if (!subscriptionId) {
      try {
        const sub = await stripe.subscriptions.create({
          customer: customer.stripeCustomerId,
          currency,
          items: [{ price: project.stripe.meteredPriceId }],
          billing_mode: { type: "flexible" },
          metadata: {
            railkit_project_id: project.id,
            railkit_project_slug: project.slug,
            railkit_external_user_id: customer.externalUserId,
          },
        });
        subscriptionId = sub.id;
      } catch {
        try {
          const sub = await stripe.subscriptions.create({
            customer: customer.stripeCustomerId,
            currency,
            items: [{ price: project.stripe.meteredPriceId }],
            metadata: {
              railkit_project_id: project.id,
              railkit_project_slug: project.slug,
              railkit_external_user_id: customer.externalUserId,
            },
          });
          subscriptionId = sub.id;
        } catch {
          // Graceful fallback
        }
      }
    }

    // 3. Ensure cryptographic rk_live_... license key is minted
    if (!customer.licenseKey || !customer.licenseKey.startsWith("rk_live_")) {
      customer.licenseKey = `rk_live_${crypto.randomBytes(14).toString("hex")}`;
    }

    try {
      await stripe.customers.update(customer.stripeCustomerId, {
        metadata: {
          railkit_project_id: project.id,
          railkit_project_slug: project.slug,
          railkit_external_user_id: customer.externalUserId,
          railkit_license_key: customer.licenseKey,
          export_guardrails: "active",
        },
      });
    } catch {
      // Non-fatal
    }

    customer.subscriptionId = subscriptionId;
    customer.creditsGranted += creditsToGrant;
    customer.totalPaidUsd = Number((customer.totalPaidUsd + paidUsd).toFixed(2));
    customer.status = "active";

    upsertCustomer(customer);
    markSessionProcessed(session.id);

    return NextResponse.json({
      verified: true,
      alreadyFulfilled: false,
      projectSlug: project.slug,
      packName: pack?.name ?? "Credit Pack",
      creditsGrantedNow: creditsToGrant,
      amountPaid: amountPaidMajor,
      currency: currency.toUpperCase(),
      creditGrantId,
      subscriptionId,
      customer,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to verify Checkout Session";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
