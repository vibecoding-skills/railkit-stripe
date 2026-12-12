import crypto from "crypto";
import { corsJson, corsOptions, extractApiKey } from "@/lib/cors";
import { projectModelPrice, UnknownModelError, valueTokens } from "@/lib/models";
import { getAppUrl, getStripe, isStripeConfigured } from "@/lib/stripe";
import {
  appendUsageLog,
  atomicDeductCustomerCredits,
  getProjectByApiKey,
} from "@/lib/store";
import { pingFromServer } from "@/lib/installPing";

export async function OPTIONS() {
  return corsOptions();
}

export async function POST(req: Request) {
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
        message: "No RailKit project matches this API key.",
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
    const attempt = atomicDeductCustomerCredits(
      project.id,
      userId,
      valuation.creditsRequired,
      valuation.providerCostUsd,
      valuation.billedUsd
    );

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

    if (isStripeConfigured() && attempt.customer?.stripeCustomerId) {
      try {
        const stripe = getStripe();
        const identifier = crypto.randomUUID();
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
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to meter token usage";
    return corsJson({ error: message }, { status: 500 });
  }
}
