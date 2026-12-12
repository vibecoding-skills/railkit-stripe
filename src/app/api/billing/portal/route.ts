import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { getAppUrl, getStripe, isStripeConfigured } from "@/lib/stripe";
import { getCustomerById, readStore } from "@/lib/store";

export async function POST(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;

  if (!isStripeConfigured()) {
    return NextResponse.json(
      { error: "STRIPE_SECRET_KEY is not configured." },
      { status: 400 }
    );
  }

  try {
    const body = (await req.json()) as {
      customerId?: string;
      returnPath?: string;
    };
    const store = readStore();
    const customer = body.customerId
      ? getCustomerById(body.customerId)
      : store.customers[0] || null;

    if (!customer) {
      return NextResponse.json(
        { error: "No customer found to open Billing Portal." },
        { status: 404 }
      );
    }

    const stripe = getStripe();
    const appUrl = getAppUrl(req);
    const returnUrl = `${appUrl}${body.returnPath || "/"}`;

    const portalSession = await stripe.billingPortal.sessions.create({
      customer: customer.stripeCustomerId,
      return_url: returnUrl,
    });

    return NextResponse.json({ url: portalSession.url });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Failed to create Billing Portal session";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
