import {
  callLiveGemini,
  gatewayJson,
  gatewayOptions,
  preFlightCheck,
  settleGatewayUsage,
} from "@/lib/gateway";
import { getProjectBySlug } from "@/lib/store";
import { getAppUrl } from "@/lib/stripe";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return gatewayOptions();
}

/**
 * Server-side proxy for the PixelMint Studio demo client.
 * Holds the RailKit project API key strictly server-side so the browser never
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

  const projectSlug =
    typeof body.projectSlug === "string" ? body.projectSlug.trim() : "";
  const externalUserId =
    typeof body.userId === "string" ? body.userId.trim() : "";
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";

  if (!projectSlug) {
    return gatewayJson(
      { error: "missing_project_slug", message: "Provide projectSlug in JSON body." },
      { status: 400 }
    );
  }

  const project = getProjectBySlug(projectSlug);
  if (!project) {
    return gatewayJson(
      { error: "project_not_found", message: "No RailKit project matches this slug." },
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
  const check = preFlightCheck(project, externalUserId, appUrl);
  if (!check.allowed) {
    return gatewayJson(check.body, {
      status: 402,
      headers: check.headers,
    });
  }

  // 2. Resolve server-side Gemini API key
  const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
  if (!geminiApiKey) {
    return gatewayJson(
      {
        error: "missing_gemini_api_key",
        message: "GEMINI_API_KEY is not configured on the RailKit server.",
      },
      { status: 400 }
    );
  }

  try {
    // 3. Forward to live Google Gemini REST API in image mode
    const geminiResult = await callLiveGemini({
      apiKey: geminiApiKey,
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

    const finalHeaders: Record<string, string> = {
      ...headers,
      ...(geminiResult.imageOutputTokens > 0
        ? {
            "X-RailKit-Image-Output-Tokens": String(
              geminiResult.imageOutputTokens
            ),
          }
        : {}),
    };

    return gatewayJson(
      {
        ok: true,
        mode: "image",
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
