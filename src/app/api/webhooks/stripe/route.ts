import crypto from "crypto";
import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { appendEvent, revokeLicenseKey } from "@/lib/store";

export async function POST(req: Request) {
  if (!isStripeConfigured()) {
    return NextResponse.json(
      { error: "STRIPE_SECRET_KEY is not configured." },
      { status: 400 }
    );
  }

  try {
    const rawBody = await req.text();
    const signature = req.headers.get("stripe-signature");
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
    const stripe = getStripe();

    let event: Stripe.Event;

    if (webhookSecret && signature) {
      event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
    } else {
      event = JSON.parse(rawBody) as Stripe.Event;
    }

    switch (event.type) {
      case "charge.refunded": {
        const charge = event.data.object as Stripe.Charge;
        const stripeCustomerId =
          typeof charge.customer === "string"
            ? charge.customer
            : charge.customer?.id || "";
        if (stripeCustomerId) {
          revokeLicenseKey(
            stripeCustomerId,
            "Auto-revoked on Stripe charge.refunded webhook"
          );
        }
        break;
      }
      case "billing.alert.triggered": {
        appendEvent({
          id: `evt_${crypto.randomBytes(5).toString("hex")}`,
          timestamp: new Date().toISOString(),
          customerId: "system",
          stripeCustomerId: "system",
          action: "webhook",
          creditsConsumed: 0,
          revenueUsd: 0,
          shadowCogsUsd: 0,
          marginPercent: 100,
          gatekeeperLatencyMs: 0,
          status: "info",
          summary: `Stripe Billing Alert Triggered (${event.id}) — usage threshold crossed.`,
        });
        break;
      }
      case "invoice.paid": {
        const invoice = event.data.object as Stripe.Invoice;
        const stripeCustomerId =
          typeof invoice.customer === "string"
            ? invoice.customer
            : invoice.customer?.id || "system";
        appendEvent({
          id: `evt_${crypto.randomBytes(5).toString("hex")}`,
          timestamp: new Date().toISOString(),
          customerId: stripeCustomerId,
          stripeCustomerId,
          action: "webhook",
          creditsConsumed: 0,
          revenueUsd: Number(((invoice.amount_paid || 0) / 100).toFixed(2)),
          shadowCogsUsd: 0,
          marginPercent: 100,
          gatekeeperLatencyMs: 0,
          status: "info",
          summary: `Stripe invoice.paid (${invoice.number || invoice.id}) — ${(
            (invoice.amount_paid || 0) / 100
          ).toFixed(2)} ${(invoice.currency || "usd").toUpperCase()}`,
        });
        break;
      }
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        appendEvent({
          id: `evt_${crypto.randomBytes(5).toString("hex")}`,
          timestamp: new Date().toISOString(),
          customerId: session.metadata?.railkit_customer_id || "system",
          stripeCustomerId:
            typeof session.customer === "string" ? session.customer : "system",
          action: "webhook",
          creditsConsumed: 0,
          revenueUsd: Number(((session.amount_total || 0) / 100).toFixed(2)),
          shadowCogsUsd: 0,
          marginPercent: 100,
          gatekeeperLatencyMs: 0,
          status: "info",
          summary: `Stripe webhook checkout.session.completed (${session.id})`,
        });
        break;
      }
      default:
        break;
    }

    return NextResponse.json({ received: true, type: event.type });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Webhook verification failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
