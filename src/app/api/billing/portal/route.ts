import { NextResponse } from "next/server";
import { authorizeCustomer } from "@/lib/auth";
import { getAppUrl, isStripeConfigured, stripeFor } from "@/lib/stripe";
import { getProjectById } from "@/lib/store";

export async function POST(req: Request) {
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
    const auth = authorizeCustomer(req, body.customerId);
    if ("error" in auth) return auth.error;
    const customer = auth.customer;

    const stripe = stripeFor(getProjectById(customer.projectId));
    const appUrl = getAppUrl(req);
    const returnPath =
      typeof body.returnPath === "string" && body.returnPath.startsWith("/") && !body.returnPath.startsWith("//")
        ? body.returnPath
        : "/dashboard";
    const returnUrl = `${appUrl}${returnPath}`;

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
