import Stripe from "stripe";
import type { StripeAccountStatus, StripeConnection } from "./types";
import { decryptSecret } from "./secrets";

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
        name: "Tokentill",
        version: "0.1.0",
      },
    });
  }
  return stripeInstance;
}

const clients = new Map<string, { blob: string; client: Stripe }>();

function newClient(key: string): Stripe {
  return new Stripe(key, { typescript: true, appInfo: { name: "Tokentill", version: "0.2.0" } });
}

/**
 * The Stripe client for a website: the owner's own account when they connected
 * one, otherwise Tokentill's account.
 */
export function stripeFor(project?: { id?: string; stripeConnection?: StripeConnection } | null): Stripe {
  const conn = project?.stripeConnection;
  if (!conn) return getStripe();
  const cacheKey = project?.id ?? conn.accountId;
  const hit = clients.get(cacheKey);
  if (hit && hit.blob === conn.keyEnc) return hit.client;
  const client = newClient(decryptSecret(conn.keyEnc));
  clients.set(cacheKey, { blob: conn.keyEnc, client });
  return client;
}

/** True when the website's Stripe objects live in live mode. */
export function projectLivemode(project?: { stripeConnection?: StripeConnection } | null): boolean {
  if (project?.stripeConnection) return project.stripeConnection.livemode;
  return (process.env.STRIPE_SECRET_KEY || "").startsWith("sk_live_");
}

/** Whether the website can call Stripe at all. */
export function canBill(project?: { stripeConnection?: StripeConnection } | null): boolean {
  return !!project?.stripeConnection || isStripeConfigured();
}

/** Client for a raw key the owner just pasted (not stored yet). */
export function stripeFromKey(key: string): Stripe {
  return newClient(key);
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
