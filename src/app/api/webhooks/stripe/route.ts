import { NextResponse } from "next/server";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { handleStripeWebhook } from "@/lib/webhookHandler";

/** Webhooks from Tokentill's own Stripe account. */
export async function POST(req: Request) {
  if (!isStripeConfigured()) {
    return NextResponse.json({ error: "STRIPE_SECRET_KEY is not configured." }, { status: 400 });
  }
  return handleStripeWebhook(req, getStripe(), process.env.STRIPE_WEBHOOK_SECRET?.trim());
}
