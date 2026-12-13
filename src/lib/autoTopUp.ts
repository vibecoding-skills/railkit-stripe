import { getRemainingCredits } from "@/lib/credits";
import { creditsToMinor, paymentToUsd, projectRates } from "@/lib/fx";
import { fromMinor } from "@/lib/currency";
import { stripeFor } from "@/lib/stripe";
import { notifyOwner } from "@/lib/ownerWebhooks";
import { findProjectCustomer, getProjectById, updateCustomer } from "@/lib/store";
import type { Project, ProjectCustomer } from "@/lib/types";

const STALE_PENDING_MS = 10 * 60 * 1000;

export interface TopUpResult {
  charged: boolean;
  credits?: number;
  paymentIntentId?: string;
  error?: string;
}

/**
 * If the buyer opted in at checkout and their balance is below their threshold,
 * charge their saved card off-session for the same pack and add the credits.
 * Only one top-up runs per customer at a time.
 */
export async function topUpIfLow(project: Project, externalUserId: string): Promise<TopUpResult | null> {
  const found = findProjectCustomer(project.id, externalUserId);
  const at = found?.autoTopUp;
  if (!found || !at?.enabled || found.status === "revoked") return null;
  if (getRemainingCredits(found) >= at.thresholdCredits) return null;
  return runTopUp(project, found);
}

async function runTopUp(project: Project, found: ProjectCustomer): Promise<TopUpResult | null> {
  // Claim (synchronous, so concurrent requests can't both charge).
  let claimed = false;
  const now = Date.now();
  updateCustomer(found.id, (c) => {
    const pending = c.autoTopUp?.pendingSince ? now - Date.parse(c.autoTopUp.pendingSince) < STALE_PENDING_MS : false;
    if (!c.autoTopUp?.enabled || pending) return c;
    claimed = true;
    return { ...c, autoTopUp: { ...c.autoTopUp, pendingSince: new Date(now).toISOString() } };
  });
  if (!claimed) return null;

  const at = found.autoTopUp!;
  const n = (at.count ?? 0) + 1;
  const stripe = stripeFor(getProjectById(project.id) ?? project);
  try {
    // Payments to an India-based account from abroad must carry the buyer's
    // name and billing address (export rules) on the card and the customer.
    // Checkout records both; fill any gap from whichever side has them.
    const [sc, pm] = await Promise.all([
      stripe.customers.retrieve(found.stripeCustomerId),
      stripe.paymentMethods.retrieve(at.paymentMethodId),
    ]);
    const custName = !sc.deleted ? sc.name : null;
    const custAddr = !sc.deleted ? sc.address : null;
    const bd = pm.billing_details;
    const name = bd?.name || custName;
    const addr = bd?.address?.country ? bd.address : custAddr?.country ? custAddr : null;
    if (!name || !addr?.country) {
      throw new Error("The saved card has no billing name and address, which export payments need.");
    }
    const address = {
      line1: addr.line1 ?? undefined,
      line2: addr.line2 ?? undefined,
      city: addr.city ?? undefined,
      state: addr.state ?? undefined,
      postal_code: addr.postal_code ?? undefined,
      country: addr.country,
    };
    if (!bd?.name || !bd.address?.country) {
      await stripe.paymentMethods.update(at.paymentMethodId, { billing_details: { name, address } });
    }
    if (!custName || !custAddr?.country) {
      await stripe.customers.update(found.stripeCustomerId, { name, address });
    }
    const pi = await stripe.paymentIntents.create(
      {
        amount: at.amountMinor,
        currency: at.currency,
        customer: found.stripeCustomerId,
        payment_method: at.paymentMethodId,
        off_session: true,
        confirm: true,
        description: `${project.name} — automatic top-up (${at.credits.toLocaleString()} ${project.creditUnitName}), AI software service from ${project.domain}`,
        metadata: {
          railkit_project_id: project.id,
          railkit_customer_id: found.id,
          railkit_pack_id: at.packId,
          railkit_credits: String(at.credits),
          railkit_auto_topup: String(n),
        },
      },
      { idempotencyKey: `rk_topup_${found.id}_${n}_${at.paymentMethodId}` }
    );
    if (pi.status !== "succeeded") throw new Error(`Payment ${pi.status.replace(/_/g, " ")}`);

    const rates = projectRates(project);
    const paidUsd = await paymentToUsd(fromMinor(at.amountMinor, at.currency), at.currency, rates);
    try {
      await stripe.billing.creditGrants.create({
        customer: found.stripeCustomerId,
        name: `${project.name} — automatic top-up #${n} (${at.credits.toLocaleString()} ${project.creditUnitName})`,
        category: "paid",
        priority: 20,
        amount: {
          type: "monetary",
          monetary: { value: creditsToMinor(at.credits, project.creditPriceUsd, at.currency, rates), currency: at.currency },
        },
        applicability_config: { scope: { price_type: "metered" } },
      });
    } catch {
      // Credits still apply locally.
    }
    updateCustomer(found.id, (c) => ({
      ...c,
      creditsGranted: c.creditsGranted + at.credits,
      totalPaidUsd: Number((c.totalPaidUsd + paidUsd).toFixed(2)),
      autoTopUp: c.autoTopUp && {
        ...c.autoTopUp,
        pendingSince: undefined,
        count: n,
        lastChargedAt: new Date().toISOString(),
        lastPaymentIntentId: pi.id,
        lastError: undefined,
      },
    }));
    await notifyOwner(project, "topup.succeeded", {
      userId: found.externalUserId,
      credits: at.credits,
      amountMinor: at.amountMinor,
      currency: at.currency,
      paymentIntentId: pi.id,
    });
    return { charged: true, credits: at.credits, paymentIntentId: pi.id };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Automatic top-up failed.";
    // Stop retrying a card that failed or needs the buyer present (3-D Secure).
    updateCustomer(found.id, (c) => ({
      ...c,
      autoTopUp: c.autoTopUp && { ...c.autoTopUp, enabled: false, pendingSince: undefined, lastError: message },
    }));
    await notifyOwner(project, "topup.failed", { userId: found.externalUserId, error: message });
    return { charged: false, error: message };
  }
}
