import crypto from "crypto";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { stripeFor, isStripeConfigured } from "@/lib/stripe";
import {
  findProjectCustomer,
  getProjectById,
  getProjectBySlug,
  upsertCustomer,
} from "@/lib/store";
import type { ProjectCustomer, RegionCode } from "@/lib/types";
import { getRemainingCredits } from "@/lib/credits";
import { creditsToMinor, projectRates } from "@/lib/fx";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const denied = requireAdmin(req);
  if (denied) return denied;

  try {
    const body = (await req.json()) as {
      projectSlug?: string;
      projectId?: string;
      externalUserId?: string;
      action?: "grant" | "drain";
      credits?: number;
      region?: RegionCode;
    };

    const project = body.projectSlug
      ? getProjectBySlug(body.projectSlug)
      : body.projectId
        ? getProjectById(body.projectId)
        : null;

    if (!project) {
      return NextResponse.json(
        { error: "Project not found." },
        { status: 404 }
      );
    }

    const externalUserId = (body.externalUserId || "demo_user_1").trim();
    const action = body.action === "drain" ? "drain" : "grant";

    let customer: ProjectCustomer | null = findProjectCustomer(
      project.id,
      externalUserId
    );

    if (action === "drain") {
      if (!customer) {
        return NextResponse.json(
          {
            error: `Customer "${externalUserId}" does not exist yet. Create a test user first.`,
          },
          { status: 404 }
        );
      }

      // Revoke the remaining balance without rewriting purchase history.
      customer.creditsRevoked =
        (customer.creditsRevoked ?? 0) + getRemainingCredits(customer);

      // Keep Stripe in sync: void the customer's still-active credit grants so
      // the invoice preview no longer shows credit that Tokentill has revoked.
      let voidedGrants = 0;
      if (
        isStripeConfigured() &&
        customer.stripeCustomerId &&
        !customer.stripeCustomerId.startsWith("cus_local_")
      ) {
        try {
          const stripe = stripeFor(project);
          const grants = await stripe.billing.creditGrants.list({
            customer: customer.stripeCustomerId,
            limit: 100,
          });
          for (const g of grants.data) {
            if (g.voided_at) continue;
            if (g.expires_at && g.expires_at * 1000 <= Date.now()) continue;
            try {
              await stripe.billing.creditGrants.voidGrant(g.id);
              voidedGrants += 1;
            } catch {
              // Non-fatal: grant may already be consumed or voided
            }
          }
        } catch {
          // Non-fatal: local balance is still drained
        }
      }
      upsertCustomer(customer);

      return NextResponse.json({
        ok: true,
        action: "drain",
        voidedGrants,
        externalUserId: customer.externalUserId,
        remainingCredits: 0,
        customer,
      });
    }

    // action === "grant"
    const creditsToAdd = Math.max(
      1,
      Math.min(100_000, Math.floor(Number(body.credits) || 50))
    );
    const region: RegionCode =
      body.region === "EU" || body.region === "IN" ? body.region : "US";
    const currency: "usd" | "eur" | "inr" =
      region === "EU" ? "eur" : region === "IN" ? "inr" : "usd";

    let stripeNote: string | undefined;

    if (!customer) {
      const shortId = crypto.randomBytes(3).toString("hex");
      const email = externalUserId.includes("@")
        ? externalUserId
        : `${externalUserId.replace(/[^a-zA-Z0-9._-]/g, "") || "demo"}@${project.domain}`;
      const licenseKey = `rk_live_${crypto.randomBytes(14).toString("hex")}`;

      let stripeCustomerId = `cus_local_${shortId}`;
      let testClockId: string | undefined;
      let subscriptionId: string | undefined;

      if (isStripeConfigured()) {
        try {
          const stripe = stripeFor(project);

          // 1. Real Stripe Test Clock
          const testClock = await stripe.testHelpers.testClocks.create({
            frozen_time: Math.floor(Date.now() / 1000),
            name: `${project.name} · ${externalUserId} (Gateway Demo)`,
          });
          testClockId = testClock.id;

          // 2. Real Stripe Customer (export-safe US address for USD)
          const stripeCustomer = await stripe.customers.create({
            name: `Demo User (${externalUserId})`,
            email,
            address: {
              line1: "548 Market Street",
              city: "San Francisco",
              state: "CA",
              postal_code: "94104",
              country: "US",
            },
            test_clock: testClock.id,
            metadata: {
              railkit_project_id: project.id,
              railkit_project_slug: project.slug,
              railkit_external_user_id: externalUserId,
              railkit_license_key: licenseKey,
              railkit_demo_grant: "true",
              export_guardrails: "active",
            },
          });
          stripeCustomerId = stripeCustomer.id;

          // 3. Real Stripe Metered Subscription
          if (project.stripe.meteredPriceId) {
            try {
              const sub = await stripe.subscriptions.create({
                customer: stripeCustomer.id,
                currency,
                items: [{ price: project.stripe.meteredPriceId }],
                billing_mode: { type: "flexible" },
                metadata: {
                  railkit_project_id: project.id,
                  railkit_project_slug: project.slug,
                  railkit_external_user_id: externalUserId,
                },
              });
              subscriptionId = sub.id;
            } catch {
              try {
                const sub = await stripe.subscriptions.create({
                  customer: stripeCustomer.id,
                  currency,
                  items: [{ price: project.stripe.meteredPriceId }],
                  metadata: {
                    railkit_project_id: project.id,
                    railkit_project_slug: project.slug,
                    railkit_external_user_id: externalUserId,
                  },
                });
                subscriptionId = sub.id;
              } catch {
                // Non-fatal
              }
            }
          }
        } catch (err) {
          stripeNote =
            err instanceof Error
              ? err.message
              : "Stripe sandbox provisioning warning";
        }
      }

      customer = {
        id: `cust_${shortId}`,
        projectId: project.id,
        externalUserId,
        email,
        name: `Demo User (${externalUserId})`,
        region,
        currency,
        stripeCustomerId,
        testClockId,
        subscriptionId,
        creditsGranted: 0,
        creditsUsed: 0,
        totalPaidUsd: 0,
        totalTokenCostUsd: 0,
        totalBilledUsd: 0,
        licenseKey,
        status: "active",
        createdAt: new Date().toISOString(),
      };
    }

    // Issue real Stripe Credit Grant for the added credits
    let creditGrantId: string | null = null;
    if (
      isStripeConfigured() &&
      customer.stripeCustomerId &&
      !customer.stripeCustomerId.startsWith("cus_local_")
    ) {
      try {
        const stripe = stripeFor(project);
        const grantMinorValue = creditsToMinor(
          creditsToAdd,
          project.creditPriceUsd,
          customer.currency || "usd",
          projectRates(project)
        );
        const grant = await stripe.billing.creditGrants.create({
          customer: customer.stripeCustomerId,
          name: `${project.name} — Gateway Starter Grant (${creditsToAdd.toLocaleString()} ${project.creditUnitName})`,
          category: "promotional",
          priority: 20,
          amount: {
            type: "monetary",
            monetary: {
              value: grantMinorValue,
              currency: customer.currency || "usd",
            },
          },
          applicability_config: {
            scope: {
              price_type: "metered",
            },
          },
        });
        creditGrantId = grant.id;
      } catch (err) {
        stripeNote =
          stripeNote ||
          (err instanceof Error
            ? err.message
            : "Stripe credit grant warning");
      }
    }

    customer.creditsGranted += creditsToAdd;
    customer.status = "active";
    upsertCustomer(customer);

    const remainingCredits = getRemainingCredits(customer);

    return NextResponse.json({
      ok: true,
      action: "grant",
      creditsAdded: creditsToAdd,
      remainingCredits,
      creditGrantId,
      stripeNote,
      customer,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update demo customer balance.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
