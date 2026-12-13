import { NextResponse } from "next/server";
import { fulfillCheckoutSession } from "@/lib/fulfill";
import { getStripe, isStripeConfigured, stripeFor } from "@/lib/stripe";
import { getProjectBySlug } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  // Sessions of websites with their own Stripe account live in that account.
  const project = getProjectBySlug((searchParams.get("project") || "").trim());
  if (!project && !isStripeConfigured()) {
    return NextResponse.json({ error: "Stripe is not configured." }, { status: 400 });
  }
  const sessionId = searchParams.get("session_id");
  if (!sessionId) {
    return NextResponse.json(
      { error: "Missing session_id query parameter." },
      { status: 400 }
    );
  }

  try {
    const stripe = project ? stripeFor(project) : getStripe();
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

    const r = await fulfillCheckoutSession(session);
    if (r.status === "not_found") {
      return NextResponse.json(
        { error: "Project or customer record not found for checkout session." },
        { status: 404 }
      );
    }
    if (r.status === "already") {
      return NextResponse.json({
        verified: true,
        alreadyFulfilled: true,
        projectSlug: r.project.slug,
        packName: r.packName,
        creditsGrantedNow: r.credits,
        customer: r.customer,
      });
    }
    return NextResponse.json({
      verified: true,
      alreadyFulfilled: false,
      projectSlug: r.project.slug,
      packName: r.packName,
      creditsGrantedNow: r.credits,
      amountPaid: r.amountPaid,
      currency: r.currency,
      creditGrantId: r.creditGrantId,
      subscriptionId: r.subscriptionId,
      customer: r.customer,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to verify Checkout Session";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
