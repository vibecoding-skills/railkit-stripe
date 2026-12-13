import type Stripe from "stripe";
import { CURRENCIES, fromMinor, roundPrice, toMinor } from "@/lib/currency";
import { creditsToMinor, getUsdRates, paymentToUsd, projectRates } from "@/lib/fx";
import { notifyOwner } from "@/lib/ownerWebhooks";
import { packCurrencyOptions } from "@/lib/provision";
import { stripeFor } from "@/lib/stripe";
import { claimSession, getCustomerById, getProjectById, updateCustomer, updateProjectBySlug } from "@/lib/store";
import type { Plan, Project } from "@/lib/types";

/** Create a monthly plan: a recurring Stripe price in every currency the website prices in. */
export async function createPlan(
  project: Project,
  input: { name: string; priceUsd: number; monthlyCredits: number }
): Promise<Plan> {
  const fx = await getUsdRates();
  const prices: Record<string, number> = { usd: input.priceUsd };
  for (const c of CURRENCIES) {
    if (c === "usd") continue;
    const r = fx.rates[c.toUpperCase()];
    if (r > 0) prices[c] = roundPrice(input.priceUsd * r, c);
  }
  const id = `plan_${input.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 20)}_${Date.now().toString(36)}`;
  const price = await stripeFor(project).prices.create({
    product: project.stripe.productId,
    currency: "usd",
    unit_amount: toMinor(input.priceUsd, "usd"),
    recurring: { interval: "month", usage_type: "licensed" },
    nickname: `${project.name} ${input.name} plan (${input.monthlyCredits.toLocaleString()} ${project.creditUnitName}/month)`,
    currency_options: packCurrencyOptions(prices),
    metadata: {
      railkit_project_slug: project.slug,
      railkit_plan_id: id,
      monthly_credits: String(input.monthlyCredits),
      fx_date: fx.date,
    },
  });
  const plan: Plan = {
    id,
    name: input.name,
    priceUsd: input.priceUsd,
    monthlyCredits: input.monthlyCredits,
    prices,
    stripePriceId: price.id,
    active: true,
    createdAt: new Date().toISOString(),
  };
  updateProjectBySlug(project.slug, (p) => ({ ...p, plans: [...(p.plans ?? []), plan] }));
  return plan;
}

export async function archivePlan(project: Project, planId: string): Promise<boolean> {
  const plan = project.plans?.find((p) => p.id === planId);
  if (!plan) return false;
  try {
    await stripeFor(project).prices.update(plan.stripePriceId, { active: false });
  } catch {
    // Already archived.
  }
  updateProjectBySlug(project.slug, (p) => ({
    ...p,
    plans: (p.plans ?? []).map((x) => (x.id === planId ? { ...x, active: false } : x)),
  }));
  return true;
}

/**
 * A plan invoice was paid (first month or a renewal): add that month's credits,
 * expiring at the end of the period, in Tokentill and as a Stripe credit grant.
 * Safe to call from both the return page and the webhook.
 */
export async function grantPlanInvoice(stripe: Stripe, invoice: Stripe.Invoice): Promise<boolean> {
  if (invoice.status !== "paid") return false;
  const subMeta =
    invoice.parent?.subscription_details?.metadata ??
    (invoice as unknown as { subscription_details?: { metadata?: Record<string, string> } }).subscription_details?.metadata ??
    {};
  const project = getProjectById(subMeta.railkit_project_id || "");
  const local = getCustomerById(subMeta.railkit_customer_id || "") ?? getCustomerById(String(invoice.customer || ""));
  const plan = project?.plans?.find((p) => p.id === subMeta.railkit_plan_id);
  if (!project || !local || !plan) return false;
  if (!claimSession(`plan:${invoice.id}`)) return false;

  const line = invoice.lines.data.find((l) => l.period?.end) ?? invoice.lines.data[0];
  const periodEnd = (line?.period?.end ?? Math.floor(Date.now() / 1000) + 31 * 86400) * 1000;
  const currency = (invoice.currency || local.currency || "usd").toLowerCase();
  let stripeGrantId: string | undefined;
  try {
    const grant = await stripe.billing.creditGrants.create({
      customer: local.stripeCustomerId,
      name: `${project.name} — ${plan.name} plan credits (${plan.monthlyCredits.toLocaleString()} ${project.creditUnitName})`,
      category: "paid",
      expires_at: Math.floor(periodEnd / 1000),
      amount: {
        type: "monetary",
        monetary: { value: creditsToMinor(plan.monthlyCredits, project.creditPriceUsd, currency, projectRates(project)), currency },
      },
      applicability_config: { scope: { price_type: "metered" } },
      metadata: { railkit_project_id: project.id, railkit_plan_id: plan.id, railkit_invoice: invoice.id ?? "" },
    });
    stripeGrantId = grant.id;
  } catch {
    // Credits still apply locally.
  }
  const subId =
    (invoice.parent?.subscription_details?.subscription as string | undefined) ??
    (typeof (invoice as unknown as { subscription?: string }).subscription === "string"
      ? (invoice as unknown as { subscription: string }).subscription
      : undefined);
  const paidUsd = await paymentToUsd(fromMinor(invoice.amount_paid || 0, currency), currency, projectRates(project));
  const updated = updateCustomer(local.id, (c) => ({
    ...c,
    currency,
    totalPaidUsd: Number((c.totalPaidUsd + paidUsd).toFixed(2)),
    plan: { planId: plan.id, name: plan.name, status: "active" as const, currentPeriodEnd: new Date(periodEnd).toISOString(), subscriptionId: subId },
    creditsGranted: c.creditsGranted + plan.monthlyCredits,
    promos: [
      ...(c.promos ?? []),
      {
        source: "plan" as const,
        credits: plan.monthlyCredits,
        used: 0,
        grantedAt: new Date().toISOString(),
        expiresAt: new Date(periodEnd).toISOString(),
        stripeGrantId,
        note: `${plan.name} plan`,
      },
    ].slice(-24),
    status: "active",
  }));
  await notifyOwner(project, "credits.purchased", {
    userId: updated?.externalUserId,
    plan: plan.name,
    credits: plan.monthlyCredits,
    invoice: invoice.id,
    renewal: invoice.billing_reason === "subscription_cycle",
  });
  return true;
}
