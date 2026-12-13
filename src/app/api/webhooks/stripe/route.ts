import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { fulfillCheckoutSession } from "@/lib/fulfill";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { revokeCustomerByStripeId } from "@/lib/store";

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

    // Only signed events from Stripe are accepted.
    if (!webhookSecret) {
      return NextResponse.json({ error: "Webhook signing secret is not configured." }, { status: 503 });
    }
    if (!signature) {
      return NextResponse.json({ error: "Missing Stripe-Signature header." }, { status: 400 });
    }
    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
    } catch {
      return NextResponse.json({ error: "Invalid signature." }, { status: 400 });
    }

    switch (event.type) {
      case "charge.refunded": {
        const charge = event.data.object as Stripe.Charge;
        const stripeCustomerId =
          typeof charge.customer === "string"
            ? charge.customer
            : charge.customer?.id || "";
        if (stripeCustomerId) {
          revokeCustomerByStripeId(stripeCustomerId);
        }
        break;
      }
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.payment_status === "paid") {
          await fulfillCheckoutSession(session);
        }
        break;
      }
      case "billing.alert.triggered":
      case "invoice.paid":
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
