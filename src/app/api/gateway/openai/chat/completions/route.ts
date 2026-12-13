import { topUpIfLow } from "@/lib/autoTopUp";
import { checkHourlyCap, checkMonthlyBudget } from "@/lib/limits";
import { ensureTrialCustomer } from "@/lib/promo";
import { claimKey, idempotencyKey, saveKey } from "@/lib/idempotency";
import {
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
      {
        error: {
          type: "invalid_request_error",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400 }
    );
  }

  const bodyUserId =
    typeof body.user === "string"
      ? body.user
      : typeof body.userId === "string"
        ? body.userId
        : undefined;

  const { apiKey, externalUserId } = extractGatewayAuth(req, bodyUserId);

  if (!apiKey) {
    return gatewayJson(
      {
        error: {
          type: "authentication_error",
          code: "missing_railkit_key",
          message:
            "Provide x-railkit-key: rk_proj_... (or x-api-key: rk_proj_...) in defaultHeaders.",
        },
      },
      { status: 401 }
    );
  }

  const project = getProjectByApiKey(apiKey);
  if (project) pingFromServer(project);
  if (!project) {
    return gatewayJson(
      {
        error: {
          type: "authentication_error",
          code: "invalid_railkit_key",
          message: "No Tokentill project matches this API key.",
        },
      },
      { status: 401 }
    );
  }

  if (!externalUserId) {
    return gatewayJson(
      {
        error: {
          type: "invalid_request_error",
          code: "missing_railkit_user",
          message:
            "Provide x-railkit-user header or standard OpenAI `user` field in the request body.",
        },
      },
      { status: 400 }
    );
  }

  // Refuse models this website hasn't priced before spending any tokens.
  const requestedModel = typeof body.model === "string" ? body.model.trim() : "";
  if (!requestedModel || !projectModelPrice(project, requestedModel)) {
    return gatewayJson(
      {
        error: {
          type: "invalid_request_error",
          code: "model_not_priced",
          message: new UnknownModelError(requestedModel || "(none)").message,
        },
      },
      { status: 400 }
    );
  }

  const appUrl = getAppUrl(req);

  // 1. Prepaid balance check BEFORE forwarding to OpenAI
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

  // 2. Resolve caller's OpenAI Authorization header (BYOK) or server fallback
  const incomingAuth = req.headers.get("authorization")?.trim();
  const openaiAuthHeader =
    incomingAuth && !incomingAuth.includes("rk_proj_")
      ? incomingAuth
      : process.env.OPENAI_API_KEY?.trim()
        ? `Bearer ${process.env.OPENAI_API_KEY.trim()}`
        : null;

  if (!openaiAuthHeader) {
    return gatewayJson(
      {
        error: {
          type: "authentication_error",
          code: "missing_openai_key",
          message:
            "Provide Authorization: Bearer sk-... header with your OpenAI API key.",
        },
      },
      { status: 401 }
    );
  }

  // Strip Tokentill-only fields before forwarding to OpenAI
  const forwardPayload = { ...body };
  delete forwardPayload.userId;

  try {
    // 3. Forward directly to live OpenAI Chat Completions API
    const upstreamRes = await fetch(
      "https://api.openai.com/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: openaiAuthHeader,
        },
        body: JSON.stringify(forwardPayload),
      }
    );

    const openaiData = (await upstreamRes.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;

    if (!upstreamRes.ok) {
      return gatewayJson(openaiData, { status: upstreamRes.status });
    }

    // 4. Intercept real usage.prompt_tokens & usage.completion_tokens
    const usageObj =
      openaiData.usage && typeof openaiData.usage === "object"
        ? (openaiData.usage as Record<string, unknown>)
        : null;
    const inputTokens = Number(usageObj?.prompt_tokens ?? 0) || 0;
    const outputTokens = Number(usageObj?.completion_tokens ?? 0) || 0;
    // Bill the model the caller requested (and priced); OpenAI may answer
    // with a dated snapshot id like "gpt-4o-mini-2024-07-18".
    const modelUsed = requestedModel;

    // 5. Deduct exact credits & fire real Stripe Billing Meter Event
    const { headers } = await settleGatewayUsage({
      project,
      customer: check.customer,
      modelId: modelUsed,
      inputTokens,
      outputTokens,
      latencyMs: check.latencyMs,
      topupUrl: check.topupUrl,
      idempotencyKey: idemKey,
    });

    // Return exact OpenAI JSON response + X-Tokentill-* telemetry headers
    return gatewayJson(openaiData, {
      status: 200,
      headers,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to forward request to OpenAI.";
    return gatewayJson(
      {
        error: {
          type: "api_connection_error",
          message,
        },
      },
      { status: 502 }
    );
  }
}
