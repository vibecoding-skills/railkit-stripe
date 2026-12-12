import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import {
  getCustomerById,
  getProjectById,
  isSessionProcessed,
  markSessionProcessed,
  revokeCustomerByStripeId,
  upsertCustomer,
} from "@/lib/store";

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
          revokeCustomerByStripeId(stripeCustomerId);
        }
        break;
      }
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (
          session.payment_status === "paid" &&
          !isSessionProcessed(session.id)
        ) {
          const projectId = session.metadata?.railkit_project_id || "";
          const localCustomerId = session.metadata?.railkit_customer_id || "";
          const stripeCustomerId =
            typeof session.customer === "string"
              ? session.customer
              : session.customer?.id || "";
          const project = getProjectById(projectId);
          const customer =
            getCustomerById(localCustomerId) ||
            getCustomerById(stripeCustomerId);

          if (project && customer) {
            const credits = Number(session.metadata?.railkit_credits) || 10000;
            const currency = (session.currency || "usd").toLowerCase();
            const amountMajor = (session.amount_total || 0) / 100;
            const paidUsd =
              currency === "usd"
                ? amountMajor
                : currency === "eur"
                  ? Number((amountMajor / 0.92).toFixed(2))
                  : Number((amountMajor / 84).toFixed(2));

            customer.creditsGranted += credits;
            customer.totalPaidUsd = Number(
              (customer.totalPaidUsd + paidUsd).toFixed(2)
            );
            customer.status = "active";
            upsertCustomer(customer);
            markSessionProcessed(session.id);
          }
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
