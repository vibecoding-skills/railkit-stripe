import type Stripe from "stripe";
import { NextResponse } from "next/server";
import { fulfillCheckoutSession } from "@/lib/fulfill";
import { grantPlanInvoice } from "@/lib/plans";
import { getCustomerById, revokeCustomerByStripeId, updateCustomer } from "@/lib/store";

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
        if (session.mode === "subscription") {
          if (session.invoice) {
            const inv = await stripe.invoices.retrieve(typeof session.invoice === "string" ? session.invoice : session.invoice.id!);
            await grantPlanInvoice(stripe, inv);
          }
        } else if (session.payment_status === "paid") {
          await fulfillCheckoutSession(session);
        }
        break;
      }
      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        const cid = sub.metadata?.railkit_customer_id;
        if (cid && (!onlyProjectId || sub.metadata?.railkit_project_id === onlyProjectId)) {
          updateCustomer(cid, (c) =>
            c.plan && c.plan.subscriptionId === sub.id ? { ...c, plan: { ...c.plan, status: "canceled" } } : c
          );
        }
        break;
      }
      case "invoice.paid": {
        const inv = event.data.object as Stripe.Invoice;
        const pid = inv.parent?.subscription_details?.metadata?.railkit_project_id;
        if (onlyProjectId && pid !== onlyProjectId) break;
        await grantPlanInvoice(stripe, inv);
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
