import { topUpIfLow } from "@/lib/autoTopUp";
import { checkHourlyCap, checkMonthlyBudget } from "@/lib/limits";
import { ensureTrialCustomer } from "@/lib/promo";
import {
  callLiveGemini,
  gatewayJson,
  gatewayOptions,
  preFlightCheck,
  settleGatewayUsage,
} from "@/lib/gateway";
import { getProjectBySlug } from "@/lib/store";
import { getAppUrl } from "@/lib/stripe";
import { pingFromServer } from "@/lib/installPing";
import { projectModelPrice, UnknownModelError } from "@/lib/models";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return gatewayOptions();
}

/**
 * Server-side proxy for the PixelMint Studio demo client.
 * Holds the Tokentill project API key strictly server-side so the browser never
 * sees or transmits `rk_proj_...`.
 */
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

  // The PixelMint demo app bills its own website by default. For demos it can
  // also run as another Tokentill website (/pixelmint?site=<slug>) that prices
  // the image model, so a newly added website can be shown end to end.
  const defaultSlug = (process.env.PIXELMINT_PROJECT_SLUG || "pixelmint").trim();
  const requested = typeof body.site === "string" && /^[a-z0-9-]{1,60}$/.test(body.site) ? body.site : "";
  const requestedProject = requested ? getProjectBySlug(requested) : null;
  const projectSlug =
    requestedProject && requestedProject.selectedModelIds.includes("gemini-3.1-flash-lite-image") ? requested : defaultSlug;
  const externalUserId =
    typeof body.userId === "string" ? body.userId.trim() : "";
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";

  const project = getProjectBySlug(projectSlug);
  if (project) pingFromServer(project);
  if (!project) {
    return gatewayJson(
      { error: "project_not_found", message: "No Tokentill project matches this slug." },
      { status: 404 }
    );
  }

  if (!externalUserId) {
    return gatewayJson(
      { error: "missing_user_id", message: "Provide userId in JSON body." },
      { status: 400 }
    );
  }

  if (!prompt) {
    return gatewayJson(
      { error: "missing_prompt", message: "Provide a non-empty prompt." },
      { status: 400 }
    );
  }

  const appUrl = getAppUrl(req);

  // 1. Sub-5ms pre-flight balance check (HTTP 402 Payment Required before calling AI)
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

  // 2. Resolve server-side Gemini API key
  const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
  if (!geminiApiKey) {
    return gatewayJson(
      {
        error: "missing_gemini_api_key",
        message: "GEMINI_API_KEY is not configured on the Tokentill server.",
      },
      { status: 400 }
    );
  }

  try {
    // 3. Forward to live Google Gemini REST API in image mode
    const geminiResult = await callLiveGemini({
      apiKey: geminiApiKey,
      billableModels: project.selectedModelIds.filter((id) => projectModelPrice(project, id)),
      prompt,
      mode: "image",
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
    });

    // End users see what they spent, not PixelMint's costs or margin — those
    // are in the Tokentill dashboard (Usage).
    void headers;
    return gatewayJson(
      {
        ok: true,
        imageDataUrl: geminiResult.imageDataUrl,
        caption: geminiResult.text || null,
        creditsUsed: telemetry.creditsDeducted,
        remainingCredits: telemetry.remainingCredits,
      },
      { status: 200 }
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
