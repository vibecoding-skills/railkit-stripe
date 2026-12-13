import { encryptSecret } from "@/lib/secrets";
import { stripeFromKey } from "@/lib/stripe";
import type { StripeConnection } from "@/lib/types";

export class StripeKeyError extends Error {}

export const WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "charge.refunded",
  "invoice.paid",
  "customer.subscription.deleted",
] as const;

/**
 * Check a Stripe API key an owner pasted and describe the account it opens.
 * Accepts secret keys (sk_) and restricted keys (rk_).
 */
export async function inspectStripeKey(raw: string): Promise<StripeConnection> {
  const key = raw.trim();
  const m = /^(sk|rk)_(test|live)_[A-Za-z0-9]{20,}$/.exec(key);
  if (!m) {
    throw new StripeKeyError("Paste a Stripe secret key (sk_test_… / sk_live_…) or restricted key (rk_…).");
  }
  const stripe = stripeFromKey(key);
  let accountId = "";
  let accountName = "Stripe account";
  let country: string | null = null;
  try {
    const acct = await stripe.accounts.retrieve();
    accountId = acct.id;
    accountName = acct.settings?.dashboard?.display_name || acct.business_profile?.name || acct.email || acct.id;
    country = acct.country ?? null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (/invalid api key/i.test(msg)) throw new StripeKeyError("Stripe rejected this key.");
    // Restricted keys may not read the account; check they can at least use Billing.
    try {
      await stripe.billing.meters.list({ limit: 1 });
    } catch {
      throw new StripeKeyError(
        "This key can't use Stripe Billing. Give the restricted key write access to Billing, Checkout, Customers, Products, Prices, Coupons, PaymentIntents and Webhook endpoints."
      );
    }
    accountId = `acct_via_${m[1]}_${key.slice(-4)}`;
  }
  return {
    accountId,
    accountName,
    country,
    livemode: m[2] === "live",
    keyType: m[1] === "sk" ? "secret" : "restricted",
    keyLast4: key.slice(-4),
    keyEnc: encryptSecret(key),
    connectedAt: new Date().toISOString(),
  };
}

/** Register Tokentill's webhook in the owner's account; returns the connection with the secret stored. */
export async function registerWebhook(
  conn: StripeConnection,
  rawKey: string,
  url: string
): Promise<StripeConnection> {
  const stripe = stripeFromKey(rawKey.trim());
  try {
    const existing = await stripe.webhookEndpoints.list({ limit: 100 });
    for (const w of existing.data) if (w.url === url) await stripe.webhookEndpoints.del(w.id);
  } catch {
    // Listing is optional; creating below is what matters.
  }
  const ep = await stripe.webhookEndpoints.create({
    url,
    enabled_events: [...WEBHOOK_EVENTS],
    description: "Tokentill: credit fulfilment and refunds",
  });
  return { ...conn, webhookEndpointId: ep.id, webhookSecretEnc: ep.secret ? encryptSecret(ep.secret) : undefined };
}
