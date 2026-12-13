import crypto from "crypto";
import type Stripe from "stripe";
import { creditsToMinor, paymentToUsd, projectRates } from "@/lib/fx";
import { stripeFor } from "@/lib/stripe";
import { notifyOwner } from "@/lib/ownerWebhooks";
import { getRemainingCredits } from "@/lib/credits";
import { fromMinor } from "@/lib/currency";
import { assessPurchase, paymentFacts, type PaymentFacts } from "@/lib/risk";
import {
  claimSession,
  getCustomerById,
  getProjectById,
  releaseSession,
  updateCustomer,
} from "@/lib/store";
import type { Project, ProjectCustomer } from "@/lib/types";

export type FulfillResult =
  | { status: "not_found" }
  | { status: "already"; project: Project; customer: ProjectCustomer; credits: number; packName: string }
  | {
      status: "fulfilled";
      project: Project;
      customer: ProjectCustomer;
      credits: number;
      packName: string;
      amountPaid: number;
      currency: string;
      creditGrantId: string | null;
      subscriptionId?: string;
    };

/**
 * Grant the credits a paid Checkout Session bought. Called from both the
 * return page and the Stripe webhook; whichever runs first does the work and
 * the other sees "already". The claim happens synchronously before any await,
 * so two concurrent calls cannot both grant.
 */
export async function fulfillCheckoutSession(session: Stripe.Checkout.Session): Promise<FulfillResult> {
  const projectId = session.metadata?.railkit_project_id || "";
  const localCustomerId = session.metadata?.railkit_customer_id || "";
  const stripeCustomerId =
    typeof session.customer === "string" ? session.customer : session.customer?.id || "";

  const project = getProjectById(projectId);
  const found = getCustomerById(localCustomerId) || getCustomerById(stripeCustomerId);
  if (!project || !found) return { status: "not_found" };

  const pack = project.packs.find((p) => p.id === session.metadata?.railkit_pack_id);
  const packName = pack?.name ?? "Credit pack";
  const credits = Number(session.metadata?.railkit_credits) || pack?.credits || 0;
  if (!(credits > 0)) return { status: "not_found" };

  if (!claimSession(session.id)) {
    return { status: "already", project, customer: getCustomerById(found.id) ?? found, credits, packName };
  }

  try {
    const stripe = stripeFor(project);
    const currency = (session.currency || found.currency || "usd").toLowerCase();
    const amountPaid = fromMinor(session.amount_total || 0, currency);
    const rates = projectRates(project);
    const paidUsd = await paymentToUsd(amountPaid, currency, rates);

    // Stripe credit grant worth exactly the credits bought, at this website's rates.
    let creditGrantId: string | null = null;
    try {
      const grant = await stripe.billing.creditGrants.create({
        customer: found.stripeCustomerId,
        name: `${project.name} — ${packName} (${credits.toLocaleString()} ${project.creditUnitName})`,
        category: "paid",
        priority: 20,
        amount: {
          type: "monetary",
          monetary: { value: creditsToMinor(credits, project.creditPriceUsd, currency, rates), currency },
        },
        applicability_config: { scope: { price_type: "metered" } },
      });
      creditGrantId = grant.id;
    } catch {
      // A grant in a currency the customer can't hold is rejected; credits still apply locally.
    }

    // Metered subscription so usage beyond credits lands on an invoice.
    let subscriptionId = found.subscriptionId;
    if (!subscriptionId) {
      const base = {
        customer: found.stripeCustomerId,
        currency,
        items: [{ price: project.stripe.meteredPriceId }],
        metadata: {
          railkit_project_id: project.id,
          railkit_project_slug: project.slug,
          railkit_external_user_id: found.externalUserId,
        },
      };
      try {
        subscriptionId = (await stripe.subscriptions.create({ ...base, billing_mode: { type: "flexible" } })).id;
      } catch {
        try {
          subscriptionId = (await stripe.subscriptions.create(base)).id;
        } catch {
          // Leave unsubscribed; the next purchase tries again.
        }
      }
    }

    const licenseKey =
      found.licenseKey?.startsWith("rk_live_") ? found.licenseKey : `rk_live_${crypto.randomBytes(14).toString("hex")}`;
    try {
      await stripe.customers.update(found.stripeCustomerId, {
        metadata: {
          railkit_project_id: project.id,
          railkit_project_slug: project.slug,
          railkit_external_user_id: found.externalUserId,
          railkit_license_key: licenseKey,
        },
      });
    } catch {
      // Metadata is informational.
    }

    // Card facts for abuse checks and auto top-up.
    let facts: PaymentFacts | null = null;
    try {
      facts = await paymentFacts(stripe, session);
    } catch {
      facts = null;
    }
    const riskFlags = facts ? assessPurchase(found, session, facts) : [];

    // Auto top-up opt-in: keep the card saved at checkout for off-session charges.
    let autoTopUp: ProjectCustomer["autoTopUp"];
    const below = Number(session.metadata?.railkit_auto_topup_below) || 0;
    if (below > 0 && facts?.paymentMethodId) {
      try {
        const pm = facts.paymentMethodId;
        if (pm && session.amount_total) {
          autoTopUp = {
            enabled: true,
            packId: pack?.id ?? project.packs[0].id,
            credits,
            amountMinor: session.amount_total,
            currency,
            paymentMethodId: pm,
            thresholdCredits: below,
            count: 0,
          };
        }
      } catch {
        // Purchase still counts; auto top-up just isn't switched on.
      }
    }

    // Apply to the latest record so usage metered during the awaits isn't lost.
    const customer = updateCustomer(found.id, (c) => ({
      ...c,
      ...(autoTopUp ? { autoTopUp } : {}),
      riskFlags: [...(c.riskFlags ?? []), ...riskFlags].slice(-20),
      cardFingerprints: facts?.fingerprint
        ? [...new Set([...(c.cardFingerprints ?? []), facts.fingerprint])].slice(-10)
        : c.cardFingerprints,
      licenseKey,
      subscriptionId,
      creditsGranted: c.creditsGranted + credits,
      totalPaidUsd: Number((c.totalPaidUsd + paidUsd).toFixed(2)),
      status: "active",
    }));
    if (!customer) throw new Error("Customer record disappeared during checkout.");

    await notifyOwner(project, "credits.purchased", {
      userId: customer.externalUserId,
      email: customer.email,
      credits,
      amount: amountPaid,
      currency,
      balance: getRemainingCredits(customer),
      autoTopUp: !!autoTopUp,
      checkoutSessionId: session.id,
    });
    if (riskFlags.length) {
      await notifyOwner(project, "buyer.flagged", {
        userId: customer.externalUserId,
        email: customer.email,
        flags: riskFlags.map((f) => ({ type: f.type, detail: f.detail })),
      });
    }

    return {
      status: "fulfilled",
      project,
      customer,
      credits,
      packName,
      amountPaid,
      currency: currency.toUpperCase(),
      creditGrantId,
      subscriptionId,
    };
  } catch (err) {
    releaseSession(session.id);
    throw err;
  }
}
