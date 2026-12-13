import { topUpIfLow } from "@/lib/autoTopUp";
import { checkHourlyCap, checkMonthlyBudget } from "@/lib/limits";
import { ensureTrialCustomer } from "@/lib/promo";
import { claimKey, idempotencyKey, saveKey } from "@/lib/idempotency";
import {
  callLiveGemini,
  extractGatewayAuth,
  gatewayJson,
  gatewayOptions,
  preFlightCheck,
  settleGatewayUsage,
} from "@/lib/gateway";
import { getProjectByApiKey } from "@/lib/store";
import { getAppUrl } from "@/lib/stripe";
import { pingFromServer } from "@/lib/installPing";
import { projectModelPrice, UnknownModelError } from "@/lib/models";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return gatewayOptions();
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return gatewayJson(
      { error: "invalid_json", message: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  const bodyUserId =
    typeof body.userId === "string"
      ? body.userId
      : typeof body.email === "string"
        ? body.email
        : undefined;

  const { apiKey, externalUserId } = extractGatewayAuth(req, bodyUserId);

  if (!apiKey) {
    return gatewayJson(
      {
        error: "missing_api_key",
        message:
          "Provide x-railkit-key: rk_proj_... (or x-api-key: rk_proj_...).",
      },
      { status: 401 }
    );
  }

  const project = getProjectByApiKey(apiKey);
  if (project) pingFromServer(project);
  if (!project) {
    return gatewayJson(
      {
        error: "invalid_api_key",
        message: "No Tokentill project matches this API key.",
      },
      { status: 401 }
    );
  }

  if (!externalUserId) {
    return gatewayJson(
      {
        error: "missing_user_id",
        message: "Provide x-railkit-user header or userId in JSON body.",
      },
      { status: 400 }
    );
  }

  const appUrl = getAppUrl(req);

  // 1. Sub-5ms pre-flight balance check (HTTP 402 Payment Required before calling AI)
  // Idempotency-Key: a key that was already used is refused, so a retried
  // request is never billed (or sent to the model) twice.
  const idemKey = idempotencyKey(req);
  if (idemKey) {
    const claim = claimKey(project.id, idemKey);
    if (claim.state !== "new") {
      return gatewayJson(
        {
          error: "idempotency_key_reused",
          message: "This Idempotency-Key was already used. Send a new key for a new request.",
        },
        { status: 409, headers: { "Idempotent-Replayed": "true" } }
      );
    }
    saveKey(project.id, idemKey, 200, { gateway: true });
  }
  await ensureTrialCustomer(project, externalUserId);
  await topUpIfLow(project, externalUserId);
  const check = preFlightCheck(project, externalUserId, appUrl);
  if (!check.allowed) {
    return gatewayJson(check.body, {
      status: 402,
      headers: check.headers,
    });
  }
  const overBudget = checkMonthlyBudget(check.customer, 1);
  if (overBudget) {
    return gatewayJson(
      {
        error: "budget_exceeded",
        message: `Monthly budget reached (${overBudget.used.toLocaleString()} of ${overBudget.budget.toLocaleString()} ${project.creditUnitName}).`,
      },
      { status: 429 }
    );
  }
  const capHit = checkHourlyCap(project, check.customer, 1);
  if (capHit) {
    return gatewayJson(
      {
        error: "usage_limit",
        message: `Hourly limit reached (${capHit.usedLastHour.toLocaleString()} of ${capHit.cap.toLocaleString()} ${project.creditUnitName}). Try again later.`,
        retryAfterSec: capHit.retryAfterSec,
      },
      { status: 429, headers: { "Retry-After": String(capHit.retryAfterSec) } }
    );
  }

  // 2. Resolve BYOK Gemini key from header or server GEMINI_API_KEY fallback
  const geminiApiKey =
    req.headers.get("x-gemini-api-key")?.trim() ||
    process.env.GEMINI_API_KEY?.trim();

  if (!geminiApiKey) {
    return gatewayJson(
      {
        error: "missing_gemini_api_key",
        message:
          "Provide x-gemini-api-key header or configure GEMINI_API_KEY on the Tokentill server.",
      },
      { status: 400 }
    );
  }

  try {
    const requestedModel =
      typeof body.model === "string" ? body.model : undefined;
    const prompt = typeof body.prompt === "string" ? body.prompt : undefined;
    const mode = body.mode === "image" ? "image" : "text";
    const hasRawContents = Array.isArray(body.contents);

    // 3. Forward to live Google Gemini REST API
    const geminiResult = await callLiveGemini({
      apiKey: geminiApiKey,
      billableModels: project.selectedModelIds.filter((id) => projectModelPrice(project, id)),
      model: requestedModel,
      prompt,
      mode,
      rawBody: hasRawContents ? body : undefined,
    });

    // 4. Intercept real usageMetadata tokens, deduct exact credits, and emit Stripe Meter Event
    const { telemetry, headers } = await settleGatewayUsage({
      project,
      customer: check.customer,
      modelId: geminiResult.modelUsed,
      inputTokens: geminiResult.inputTokens,
      outputTokens: geminiResult.outputTokens,
      latencyMs: check.latencyMs,
      topupUrl: check.topupUrl,
      idempotencyKey: idemKey,
    });

    const finalHeaders: Record<string, string> = {
      ...headers,
      ...(geminiResult.imageOutputTokens > 0
        ? {
            "X-Tokentill-Image-Output-Tokens": String(
              geminiResult.imageOutputTokens
            ),
          }
        : {}),
    };

    return gatewayJson(
      {
        ok: true,
        mode,
        responseText: geminiResult.text,
        imageDataUrl: geminiResult.imageDataUrl,
        imageOutputTokens: geminiResult.imageOutputTokens,
        modelUsed: geminiResult.modelUsed,
        usage: {
          inputTokens: geminiResult.inputTokens,
          outputTokens: geminiResult.outputTokens,
          imageOutputTokens: geminiResult.imageOutputTokens,
          totalTokens: geminiResult.inputTokens + geminiResult.outputTokens,
        },
        billing: {
          providerCostUsd: telemetry.providerCostUsd,
          billedUsd: telemetry.billedUsd,
          marginUsd: telemetry.marginUsd,
          marginPercent: telemetry.marginPercent,
          creditsDeducted: telemetry.creditsDeducted,
          remainingCredits: telemetry.remainingCredits,
          stripeMeterEventId: telemetry.stripeMeterEventId,
          stripeNote: telemetry.stripeNote,
          latencyMs: telemetry.latencyMs,
        },
        rawGeminiUsage: geminiResult.rawGeminiUsage,
        headers: finalHeaders,
      },
      { status: 200, headers: finalHeaders }
    );
  } catch (err) {
    if (err instanceof UnknownModelError) {
      return gatewayJson({ error: "model_not_priced", message: err.message }, { status: 400 });
    }
    const message =
      err instanceof Error ? err.message : "Live Gemini proxy request failed.";
    return gatewayJson(
      {
        error: "upstream_gemini_error",
        message,
      },
      { status: 502 }
    );
  }
}
