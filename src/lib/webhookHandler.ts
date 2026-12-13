import type Stripe from "stripe";
import { NextResponse } from "next/server";
import { fulfillCheckoutSession } from "@/lib/fulfill";
import { getCustomerById, revokeCustomerByStripeId } from "@/lib/store";

/**
 * Verify a Stripe webhook and act on it. `secret` is the signing secret of the
 * account the event came from; `onlyProjectId` restricts which website's
 * sessions this endpoint may fulfil.
 */
export async function handleStripeWebhook(
  req: Request,
  stripe: Stripe,
  secret: string | undefined,
  onlyProjectId?: string
) {
  const rawBody = await req.text();
  const signature = req.headers.get("stripe-signature");
  if (!secret) {
    return NextResponse.json({ error: "Webhook signing secret is not configured." }, { status: 503 });
  }
  if (!signature) {
    return NextResponse.json({ error: "Missing Stripe-Signature header." }, { status: 400 });
  }
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, secret);
  } catch {
    return NextResponse.json({ error: "Invalid signature." }, { status: 400 });
  }

  try {
    switch (event.type) {
      case "charge.refunded": {
        const charge = event.data.object as Stripe.Charge;
        const id = typeof charge.customer === "string" ? charge.customer : charge.customer?.id || "";
        const local = id ? getCustomerById(id) : null;
        if (local && (!onlyProjectId || local.projectId === onlyProjectId)) revokeCustomerByStripeId(id);
        break;
      }
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object as Stripe.Checkout.Session;
        const projectId = session.metadata?.railkit_project_id;
        if (onlyProjectId && projectId !== onlyProjectId) break;
        if (session.payment_status === "paid") await fulfillCheckoutSession(session);
        break;
      }
      default:
        break;
    }
    return NextResponse.json({ received: true, type: event.type });
  } catch (err) {
    // 500 makes Stripe retry later.
    return NextResponse.json({ error: err instanceof Error ? err.message : "Webhook failed" }, { status: 500 });
  }
}
