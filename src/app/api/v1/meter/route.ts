import crypto from "crypto";
import { corsJson, corsOptions, extractApiKey } from "@/lib/cors";
import { projectModelPrice, UnknownModelError, valueTokens } from "@/lib/models";
import { canBill, getAppUrl, stripeFor } from "@/lib/stripe";
import {
  appendUsageLog,
  atomicDeductCustomerCredits,
  findProjectCustomer,
  getProjectByApiKey,
} from "@/lib/store";
import { checkHourlyCap, checkMonthlyBudget } from "@/lib/limits";
import { ensureTrialCustomer } from "@/lib/promo";
import { maybeLowBalance } from "@/lib/ownerWebhooks";
import { pingFromServer } from "@/lib/installPing";
import { topUpIfLow, type TopUpResult } from "@/lib/autoTopUp";
import { claimKey, idempotencyKey, meterIdentifier, releaseKey, saveKey } from "@/lib/idempotency";

export async function OPTIONS() {
  return corsOptions();
}

async function handleMeter(req: Request, idemKey: string | null) {
  const apiKey = extractApiKey(req);
  if (!apiKey) {
    return corsJson(
      {
        error: "missing_api_key",
        message: "Provide x-api-key: rk_proj_... or Authorization: Bearer rk_proj_...",
      },
      { status: 401 }
    );
  }

  const project = getProjectByApiKey(apiKey);
  if (project) pingFromServer(project);
  if (!project) {
    return corsJson(
      {
        error: "invalid_api_key",
        message: "No Tokentill project matches this API key.",
      },
      { status: 401 }
    );
  }

  try {
    const body = (await req.json()) as {
      userId?: string;
      email?: string;
      modelId?: string;
      inputTokens?: number;
      outputTokens?: number;
    };

    const userId = (body.userId || body.email || "").trim();
    if (!userId) {
      return corsJson(
        { error: "missing_user_id", message: "userId (or email) is required." },
        { status: 400 }
      );
    }

    const modelId = body.modelId?.trim() || "";
    const price = modelId ? projectModelPrice(project, modelId) : null;
    if (!price) {
      return corsJson(
        {
          error: "model_not_priced",
          message: modelId
            ? new UnknownModelError(modelId).message
            : "Provide modelId — the model this request used.",
          pricedModels: project.selectedModelIds,
        },
        { status: 400 }
      );
    }
    const inputTokens = Math.max(0, Math.floor(Number(body.inputTokens) || 0));
    const outputTokens = Math.max(0, Math.floor(Number(body.outputTokens) || 0));

    // 1. Value tokens at this website's own prices
    const valuation = valueTokens({
      modelId,
      inputTokens,
      outputTokens,
      targetMarginPercent: project.targetMarginPercent,
      creditPriceUsd: project.creditPriceUsd,
      price,
    });

    const appUrl = getAppUrl(req);
    const topupUrl = `${appUrl}/p/${encodeURIComponent(project.slug)}?user=${encodeURIComponent(userId)}${
      body.email ? `&email=${encodeURIComponent(body.email)}` : ""
    }`;

    // 2. Atomically check & deduct end-user's credit balance
    const deduct = () => atomicDeductCustomerCredits(
      project.id,
      userId,
      valuation.creditsRequired,
      valuation.providerCostUsd,
      valuation.billedUsd
    );
    // New user + free trial on this website: create them with trial credits.
    await ensureTrialCustomer(project, userId);
    const existing = findProjectCustomer(project.id, userId);
    const capHit = existing ? checkHourlyCap(project, existing, valuation.creditsRequired) : null;
    if (capHit) {
      return corsJson(
        {
          blocked: true,
          error: "usage_limit",
          message: `Hourly limit reached (${capHit.usedLastHour.toLocaleString()} of ${capHit.cap.toLocaleString()} ${project.creditUnitName}). Try again later.`,
          requiredCredits: valuation.creditsRequired,
          retryAfterSec: capHit.retryAfterSec,
        },
        { status: 429, headers: { "Retry-After": String(capHit.retryAfterSec) } }
      );
    }
    const overBudget = existing ? checkMonthlyBudget(existing, valuation.creditsRequired) : null;
    if (overBudget) {
      return corsJson(
        {
          blocked: true,
          error: "budget_exceeded",
          message: `Monthly budget reached (${overBudget.used.toLocaleString()} of ${overBudget.budget.toLocaleString()} ${project.creditUnitName}).`,
          requiredCredits: valuation.creditsRequired,
        },
        { status: 429 }
      );
    }
    let attempt = deduct();
    let topUp: TopUpResult | null = null;
    if (!attempt.allowed && attempt.reason !== "CUSTOMER_REVOKED") {
      // Saved-card top-up, then one retry, before refusing the request.
      topUp = await topUpIfLow(project, userId);
      if (topUp?.charged) attempt = deduct();
    }

    if (!attempt.allowed) {
      appendUsageLog({
        id: `usg_${crypto.randomBytes(6).toString("hex")}`,
        projectId: project.id,
        customerId: attempt.customer?.id ?? "unregistered",
        externalUserId: userId,
        modelId: valuation.modelId,
        inputTokens,
        outputTokens,
        providerCostUsd: valuation.providerCostUsd,
        creditsDeducted: 0,
        billedUsd: 0,
        marginUsd: 0,
        latencyMs: attempt.latencyMs,
        status: "blocked_402",
        createdAt: new Date().toISOString(),
      });

      const errorCode =
        attempt.reason === "CUSTOMER_REVOKED"
          ? "customer_revoked"
          : "insufficient_credits";

      return corsJson(
        {
          blocked: true,
          error: errorCode,
          reason: attempt.reason,
          requiredCredits: valuation.creditsRequired,
          remainingCredits: attempt.remainingCredits,
          providerCostUsd: valuation.providerCostUsd,
          billedUsd: valuation.billedUsd,
          latencyMs: attempt.latencyMs,
          topupUrl,
        },
        { status: 402 }
      );
    }

    // 3. Emit real Stripe Billing Meter Event with UUID idempotency key
    let stripeMeterEventId: string | undefined;
    let stripeNote: string | undefined;

    if (canBill(project) && attempt.customer?.stripeCustomerId) {
      try {
        const stripe = stripeFor(project);
        const identifier = meterIdentifier(project.id, idemKey);
        const meterEvent = await stripe.billing.meterEvents.create({
          event_name: project.stripe.meterEventName,
          identifier,
          payload: {
            stripe_customer_id: attempt.customer.stripeCustomerId,
            value: String(valuation.creditsRequired),
          },
        });
        stripeMeterEventId = meterEvent.identifier || identifier;
      } catch (err) {
        stripeNote =
          err instanceof Error
            ? err.message
            : "Stripe meter event emission warning";
      }
    }

    appendUsageLog({
      id: `usg_${crypto.randomBytes(6).toString("hex")}`,
      projectId: project.id,
      customerId: attempt.customer!.id,
      externalUserId: attempt.customer!.externalUserId,
      modelId: valuation.modelId,
      inputTokens,
      outputTokens,
      providerCostUsd: valuation.providerCostUsd,
      creditsDeducted: valuation.creditsRequired,
      billedUsd: valuation.billedUsd,
      marginUsd: valuation.marginUsd,
      stripeMeterEventId,
      latencyMs: attempt.latencyMs,
      status: "metered",
      createdAt: new Date().toISOString(),
    });

    return corsJson({
      ok: true,
      projectSlug: project.slug,
      userId: attempt.customer!.externalUserId,
      modelId: valuation.modelId,
      inputTokens,
      outputTokens,
      creditsDeducted: valuation.creditsRequired,
      remainingCredits: attempt.remainingCredits,
      providerCostUsd: valuation.providerCostUsd,
      billedUsd: valuation.billedUsd,
      marginUsd: valuation.marginUsd,
      marginPercent: valuation.marginPercent,
      stripeMeterEventId: stripeMeterEventId ?? null,
      stripeNote,
      latencyMs: attempt.latencyMs,
      topupUrl,
      autoTopUp: await (async () => {
        await maybeLowBalance(project, userId, attempt.remainingCredits + valuation.creditsRequired, attempt.remainingCredits);
        return topUp ?? (await topUpIfLow(project, userId));
      })(),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to meter token usage";
    return corsJson({ error: message }, { status: 500 });
  }
}

/**
 * POST /api/v1/meter. Send an Idempotency-Key header to make retries safe:
 * a repeated key returns the first response instead of charging again.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  let parsed: { idempotencyKey?: unknown } = {};
  try {
    parsed = JSON.parse(raw || "{}");
  } catch {
    // handleMeter reports the bad body.
  }
  const key = idempotencyKey(req, parsed);
  const project = key ? getProjectByApiKey(extractApiKey(req) || "") : null;
  const forward = () => handleMeter(new Request(req.url, { method: "POST", headers: req.headers, body: raw }), key);
  if (!key || !project) return forward();

  const claim = claimKey(project.id, key);
  if (claim.state === "replay") {
    return corsJson(claim.body as object, { status: claim.status, headers: { "Idempotent-Replayed": "true" } });
  }
  if (claim.state === "in_progress") {
    return corsJson(
      { error: "idempotency_key_in_use", message: "A request with this Idempotency-Key is still running." },
      { status: 409 }
    );
  }
  try {
    const res = await forward();
    if (res.status >= 500) {
      releaseKey(project.id, key);
      return res;
    }
    saveKey(project.id, key, res.status, await res.clone().json());
    return res;
  } catch (err) {
    releaseKey(project.id, key);
    throw err;
  }
}
