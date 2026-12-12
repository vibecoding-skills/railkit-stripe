import Stripe from "stripe";
import type { StripeAccountStatus } from "./types";

let stripeInstance: Stripe | null = null;

export function isStripeConfigured(): boolean {
  const key = process.env.STRIPE_SECRET_KEY;
  return Boolean(key && key.trim().length > 10 && !key.includes("..."));
}

export function getStripe(): Stripe {
  if (!isStripeConfigured()) {
    throw new Error(
      "STRIPE_SECRET_KEY is not configured. Add your Stripe Sandbox test key to .env.local."
    );
  }
  if (!stripeInstance) {
    stripeInstance = new Stripe(process.env.STRIPE_SECRET_KEY!.trim(), {
      typescript: true,
      appInfo: {
        name: "RailKit",
        version: "0.1.0",
      },
    });
  }
  return stripeInstance;
}

export function getAppUrl(req?: Request): string {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
  }
  if (req) {
    const origin = req.headers.get("origin");
    if (origin && /^https?:\/\//i.test(origin)) {
      return origin.replace(/\/+$/, "");
    }
    const forwardedHost =
      req.headers.get("x-forwarded-host") || req.headers.get("host");
    if (forwardedHost) {
      const host = forwardedHost.split(",")[0].trim();
      const forwardedProto = req.headers.get("x-forwarded-proto");
      const proto = forwardedProto
        ? forwardedProto.split(",")[0].trim()
        : host.startsWith("localhost") || host.startsWith("127.0.0.1")
          ? "http"
          : "https";
      return `${proto}://${host}`;
    }
    const url = new URL(req.url);
    return `${url.protocol}//${url.host}`;
  }
  return "http://localhost:3000";
}

export async function getStripeAccountStatus(): Promise<StripeAccountStatus> {
  if (!isStripeConfigured()) {
    return {
      configured: false,
      connected: false,
      accountId: null,
      displayName: null,
      country: null,
      defaultCurrency: null,
      livemode: false,
      exportGuardrailsActive: true,
      error: "Add STRIPE_SECRET_KEY to .env.local to connect your Stripe Sandbox.",
    };
  }

  try {
    const stripe = getStripe();
    const account = await stripe.accounts.retrieve();
    const livemode = process.env.STRIPE_SECRET_KEY!.startsWith("sk_live_");
    return {
      configured: true,
      connected: true,
      accountId: account.id,
      displayName:
        account.settings?.dashboard?.display_name ||
        account.business_profile?.name ||
        "Stripe Sandbox",
      country: account.country || "IN",
      defaultCurrency: (account.default_currency || "inr").toUpperCase(),
      livemode,
      exportGuardrailsActive: (account.country || "IN") === "IN",
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to connect to Stripe";
    return {
      configured: true,
      connected: false,
      accountId: null,
      displayName: null,
      country: null,
      defaultCurrency: null,
      livemode: false,
      exportGuardrailsActive: true,
      error: message,
    };
  }
}

export function stripeDashboardUrl(
  path: string,
  livemode = false
): string {
  const prefix = livemode ? "" : "/test";
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `https://dashboard.stripe.com${prefix}${normalized}`;
}
