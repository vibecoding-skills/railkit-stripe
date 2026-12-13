import crypto from "crypto";
import { creditsToMinor, projectRates } from "@/lib/fx";
import { projectLivemode, stripeFor } from "@/lib/stripe";
import { notifyOwner } from "@/lib/ownerWebhooks";
import { findProjectCustomer, readStore, updateCustomer, upsertCustomer } from "@/lib/store";
import type { Project, ProjectCustomer, PromoGrant } from "@/lib/types";

const DAY = 24 * 60 * 60 * 1000;

/**
 * Add expiring trial/bonus credits to a buyer, mirrored in Stripe as a
 * promotional credit grant that expires on the same date.
 */
export async function grantPromo(
  project: Project,
  customer: ProjectCustomer,
  credits: number,
  days: number,
  source: PromoGrant["source"],
  note?: string
): Promise<ProjectCustomer | null> {
  const expiresAt = new Date(Date.now() + Math.max(1, days) * DAY);
  let stripeGrantId: string | undefined;
  if (!customer.stripeCustomerId.startsWith("cus_local_")) {
    try {
      const currency = customer.currency || "usd";
      const grant = await stripeFor(project).billing.creditGrants.create({
        customer: customer.stripeCustomerId,
        name: `${project.name} — ${source === "trial" ? "free trial" : "bonus"} (${credits.toLocaleString()} ${project.creditUnitName})`,
        category: "promotional",
        expires_at: Math.floor(expiresAt.getTime() / 1000),
        amount: {
          type: "monetary",
          monetary: { value: creditsToMinor(credits, project.creditPriceUsd, currency, projectRates(project)), currency },
        },
        applicability_config: { scope: { price_type: "metered" } },
        metadata: { railkit_project_id: project.id, railkit_source: source },
      });
      stripeGrantId = grant.id;
    } catch {
      // Credits still apply locally.
    }
  }
  const promo: PromoGrant = {
    source,
    credits,
    used: 0,
    grantedAt: new Date().toISOString(),
    expiresAt: expiresAt.toISOString(),
    stripeGrantId,
    note,
  };
  return updateCustomer(customer.id, (c) => ({
    ...c,
    creditsGranted: c.creditsGranted + credits,
    promos: [...(c.promos ?? []), promo].slice(-20),
  }));
}

function trialsToday(projectId: string): number {
  const since = Date.now() - DAY;
  return readStore().customers.filter(
    (c) => c.projectId === projectId && c.promos?.some((p) => p.source === "trial" && Date.parse(p.grantedAt) >= since)
  ).length;
}

/**
 * First request for an unknown user: if the website offers a free trial, create
 * the buyer (in Stripe too) with trial credits. Only reached from calls signed
 * with the website's secret key, so the website vouches for the user.
 */
export async function ensureTrialCustomer(project: Project, externalUserId: string): Promise<ProjectCustomer | null> {
  const existing = findProjectCustomer(project.id, externalUserId);
  if (existing) return existing;
  const credits = Math.floor(project.trialCredits ?? 0);
  if (!(credits > 0)) return null;
  const cap = project.trialMaxPerDay ?? 100;
  if (cap > 0 && trialsToday(project.id) >= cap) return null;

  const email = externalUserId.includes("@")
    ? externalUserId
    : `${externalUserId.replace(/[^a-zA-Z0-9._-]/g, "") || "user"}@${project.domain}`;
  let stripeCustomerId = `cus_local_${crypto.randomBytes(4).toString("hex")}`;
  let testClockId: string | undefined;
  try {
    const stripe = stripeFor(project);
    if (!projectLivemode(project)) {
      try {
        testClockId = (
          await stripe.testHelpers.testClocks.create({
            frozen_time: Math.floor(Date.now() / 1000),
            name: `${project.name} · ${externalUserId} (trial)`.slice(0, 300),
          })
        ).id;
      } catch {
        testClockId = undefined;
      }
    }
    stripeCustomerId = (
      await stripe.customers.create({
        email,
        ...(testClockId ? { test_clock: testClockId } : {}),
        metadata: { railkit_project_id: project.id, railkit_external_user_id: externalUserId, railkit_trial: "true" },
      })
    ).id;
  } catch {
    // Local-only trial if Stripe is unreachable.
  }
  const customer = upsertCustomer({
    id: `cust_${crypto.randomBytes(3).toString("hex")}`,
    projectId: project.id,
    externalUserId,
    email,
    name: email,
    region: "",
    currency: "usd",
    stripeCustomerId,
    testClockId,
    creditsGranted: 0,
    creditsUsed: 0,
    totalPaidUsd: 0,
    totalTokenCostUsd: 0,
    totalBilledUsd: 0,
    licenseKey: `rk_live_${crypto.randomBytes(14).toString("hex")}`,
    status: "active",
    createdAt: new Date().toISOString(),
  });
  const granted = await grantPromo(project, customer, credits, project.trialExpiryDays ?? 14, "trial", "Free trial");
  await notifyOwner(project, "trial.started", {
    userId: externalUserId,
    credits,
    expiresInDays: project.trialExpiryDays ?? 14,
  });
  return granted;
}
