import type Stripe from "stripe";
import { readStore } from "@/lib/store";
import type { ProjectCustomer, RiskFlag } from "@/lib/types";

export interface PaymentFacts {
  paymentMethodId: string | null;
  cardCountry: string | null;
  billingCountry: string | null;
  fingerprint: string | null;
}

/** Card country, billing country and card fingerprint of a Checkout payment. */
export async function paymentFacts(stripe: Stripe, session: Stripe.Checkout.Session): Promise<PaymentFacts | null> {
  if (!session.payment_intent) return null;
  const piId = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent.id;
  const pi = await stripe.paymentIntents.retrieve(piId, { expand: ["latest_charge"] });
  const charge = typeof pi.latest_charge === "object" ? pi.latest_charge : null;
  const card = charge?.payment_method_details?.card;
  return {
    paymentMethodId: typeof pi.payment_method === "string" ? pi.payment_method : pi.payment_method?.id ?? null,
    cardCountry: card?.country ?? null,
    billingCountry:
      charge?.billing_details?.address?.country ?? session.customer_details?.address?.country ?? null,
    fingerprint: card?.fingerprint ?? null,
  };
}

/**
 * Possible abuse in a purchase:
 *  - a regional discount was applied but neither the card nor the billing address
 *    is from that country;
 *  - the same card already paid for a different buyer of this website.
 */
export function assessPurchase(
  customer: ProjectCustomer,
  session: Stripe.Checkout.Session,
  facts: PaymentFacts
): RiskFlag[] {
  const flags: RiskFlag[] = [];
  const at = new Date().toISOString();
  const claimed = (session.metadata?.railkit_country || "").toUpperCase();
  const pct = Number(session.metadata?.railkit_discount_percent) || 0;
  if (pct > 0 && claimed) {
    const card = facts.cardCountry?.toUpperCase() ?? null;
    const billing = facts.billingCountry?.toUpperCase() ?? null;
    if (card !== claimed && billing !== claimed) {
      flags.push({
        type: "country_mismatch",
        at,
        sessionId: session.id,
        claimedCountry: claimed,
        cardCountry: card ?? undefined,
        billingCountry: billing ?? undefined,
        discountPercent: pct,
        detail: `Got the ${pct}% regional price for ${claimed}, but the card is from ${card ?? "an unknown country"} and the billing address is in ${billing ?? "an unknown country"}.`,
      });
    }
  }
  if (facts.fingerprint) {
    const others = readStore()
      .customers.filter(
        (c) =>
          c.projectId === customer.projectId &&
          c.externalUserId.toLowerCase() !== customer.externalUserId.toLowerCase() &&
          c.cardFingerprints?.includes(facts.fingerprint!)
      )
      .map((c) => c.externalUserId);
    if (others.length) {
      flags.push({
        type: "shared_card",
        at,
        sessionId: session.id,
        otherUsers: [...new Set(others)].slice(0, 10),
        detail: `The same card has paid for ${others.length} other buyer${others.length === 1 ? "" : "s"}: ${[...new Set(others)].slice(0, 3).join(", ")}${others.length > 3 ? "…" : ""}. Possible multi-accounting.`,
      });
    }
  }
  return flags;
}
