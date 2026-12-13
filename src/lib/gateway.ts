import crypto from "crypto";
import { NextResponse } from "next/server";
import { projectModelPrice, UnknownModelError, valueTokens } from "./models";
import {
  appendUsageLog,
  findProjectCustomer,
  settleCustomerCredits,
} from "./store";
import { canBill, stripeFor } from "./stripe";
import { topUpIfLow } from "./autoTopUp";
import { meterIdentifier } from "./idempotency";
import { maybeLowBalance } from "./ownerWebhooks";
import type { Project, ProjectCustomer } from "./types";
import { getRemainingCredits } from "@/lib/credits";

export const GATEWAY_EXPOSE_HEADERS = [
  "X-Tokentill-Model",
  "X-Tokentill-Input-Tokens",
  "X-Tokentill-Output-Tokens",
  "X-Tokentill-Image-Output-Tokens",
  "X-Tokentill-Credits-Deducted",
  "X-Tokentill-Credits-Remaining",
  "X-Tokentill-Provider-Cost-Usd",
  "X-Tokentill-Billed-Usd",
  "X-Tokentill-Margin-Usd",
  "X-Tokentill-Stripe-Meter-Event",
  "X-Tokentill-Latency-Ms",
  "X-Tokentill-Topup-Url",
].join(", ");

export const GATEWAY_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, x-api-key, x-railkit-key, x-railkit-user, x-gemini-api-key",
  "Access-Control-Expose-Headers": GATEWAY_EXPOSE_HEADERS,
  "Access-Control-Max-Age": "86400",
};

export function gatewayJson(
  data: unknown,
  init?: { status?: number; headers?: Record<string, string> }
): NextResponse {
  return NextResponse.json(data, {
    status: init?.status ?? 200,
    headers: {
      ...GATEWAY_CORS_HEADERS,
      ...(init?.headers ?? {}),
    },
  });
}

export function gatewayOptions(): NextResponse {
  return new NextResponse(null, {
    status: 204,
    headers: GATEWAY_CORS_HEADERS,
  });
}

export interface GatewayAuthResult {
  apiKey: string | null;
  externalUserId: string | null;
}

/**
 * Extracts Tokentill project API key and end-user identifier from gateway headers or body.
 * Note: For OpenAI drop-in compatibility, Authorization: Bearer sk-... is the OpenAI key,
 * so we only treat Authorization as a Tokentill key if it starts with `rk_proj_`.
 */
export function extractGatewayAuth(
  req: Request,
  bodyUserId?: string
): GatewayAuthResult {
  let apiKey =
    req.headers.get("x-railkit-key")?.trim() ||
    req.headers.get("x-api-key")?.trim() ||
    null;

  if (!apiKey) {
    const auth = req.headers.get("authorization")?.trim();
    if (auth && auth.toLowerCase().startsWith("bearer ")) {
      const token = auth.slice(7).trim();
      if (token.startsWith("rk_proj_")) {
        apiKey = token;
      }
    }
  }

  const externalUserId =
    req.headers.get("x-railkit-user")?.trim() ||
    bodyUserId?.trim() ||
    null;

  return { apiKey, externalUserId };
}

export type PreFlightResult =
  | {
      allowed: true;
      customer: ProjectCustomer;
      remainingCredits: number;
      latencyMs: number;
      topupUrl: string;
    }
  | {
      allowed: false;
      status: 402;
      latencyMs: number;
      headers: Record<string, string>;
      body: {
        blocked: true;
        error: "insufficient_credits" | "customer_revoked";
        message: string;
        remainingCredits: 0;
        latencyMs: number;
        topupUrl: string;
      };
    };

/**
 * Sub-5ms prepaid credit balance check BEFORE forwarding to upstream AI providers.
 * Blocks with HTTP 402 Payment Required + Stripe Checkout topupUrl if balance is 0.
 */
export function preFlightCheck(
  project: Project,
  externalUserId: string,
  baseUrl: string
): PreFlightResult {
  const start = performance.now();
  const customer = findProjectCustomer(project.id, externalUserId);
  const topupUrl = `${baseUrl.replace(/\/+$/, "")}/p/${encodeURIComponent(
    project.slug
  )}?user=${encodeURIComponent(externalUserId)}`;
  const latencyMs = Number((performance.now() - start).toFixed(2));

  const remainingCredits = customer
    ? getRemainingCredits(customer)
    : 0;

  if (!customer || customer.status === "revoked" || remainingCredits <= 0) {
    const isRevoked = customer?.status === "revoked";
    appendUsageLog({
      id: `usg_${crypto.randomBytes(6).toString("hex")}`,
      projectId: project.id,
      customerId: customer?.id ?? "unregistered",
      externalUserId,
      modelId: project.selectedModelIds[0] ?? "unknown",
      inputTokens: 0,
      outputTokens: 0,
      providerCostUsd: 0,
      creditsDeducted: 0,
      billedUsd: 0,
      marginUsd: 0,
      latencyMs,
      status: "blocked_402",
      createdAt: new Date().toISOString(),
    });

    return {
      allowed: false,
      status: 402,
      latencyMs,
      headers: {
        "X-Tokentill-Credits-Remaining": "0",
        "X-Tokentill-Latency-Ms": String(latencyMs),
        "X-Tokentill-Topup-Url": topupUrl,
      },
      body: {
        blocked: true,
        error: isRevoked ? "customer_revoked" : "insufficient_credits",
        message: !customer
          ? `No Tokentill credit balance found for user "${externalUserId}". Top up via Stripe Checkout before calling AI models.`
          : isRevoked
            ? `Access for user "${externalUserId}" has been revoked.`
            : `Insufficient ${project.creditUnitName} (0 remaining). Top up via Stripe Checkout to continue.`,
        remainingCredits: 0,
        latencyMs,
        topupUrl,
      },
    };
  }

  return {
    allowed: true,
    customer,
    remainingCredits,
    latencyMs,
    topupUrl,
  };
}

export interface SettleGatewayInput {
  project: Project;
  customer: ProjectCustomer;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  topupUrl?: string;
  /** Caller's Idempotency-Key; reused as the Stripe meter event identifier. */
  idempotencyKey?: string | null;
}

export interface GatewayBillingTelemetry {
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  providerCostUsd: number;
  billedUsd: number;
  marginUsd: number;
  marginPercent: number;
  creditsDeducted: number;
  remainingCredits: number;
  stripeMeterEventId: string | null;
  stripeNote?: string;
  latencyMs: number;
}

/**
 * Values real intercepted tokens, deducts exact credits (minimum 1 credit),
 * fires a real idempotent Stripe Billing Meter Event, and logs usage.
 */
export async function settleGatewayUsage({
  project,
  customer,
  modelId,
  inputTokens,
  outputTokens,
  latencyMs,
  topupUrl,
  idempotencyKey,
}: SettleGatewayInput): Promise<{
  telemetry: GatewayBillingTelemetry;
  headers: Record<string, string>;
}> {
  const safeIn = Math.max(0, Math.floor(Number(inputTokens) || 0));
  const safeOut = Math.max(0, Math.floor(Number(outputTokens) || 0));

  const price = projectModelPrice(project, modelId);
  if (!price) throw new UnknownModelError(modelId);
  const valuation = valueTokens({
    modelId,
    inputTokens: safeIn,
    outputTokens: safeOut,
    targetMarginPercent: project.targetMarginPercent,
    creditPriceUsd: project.creditPriceUsd,
    price,
  });

  const creditsDeducted = Math.max(1, valuation.creditsRequired);

  const settled = settleCustomerCredits(
    project.id,
    customer.externalUserId,
    creditsDeducted,
    valuation.providerCostUsd,
    valuation.billedUsd
  );

  const remainingCredits = settled.remainingCredits;

  let stripeMeterEventId: string | null = null;
  let stripeNote: string | undefined;

  if (canBill(project) && customer.stripeCustomerId) {
    try {
      const stripe = stripeFor(project);
      const identifier = meterIdentifier(project.id, idempotencyKey ?? null);
      const meterEvent = await stripe.billing.meterEvents.create({
        event_name: project.stripe.meterEventName,
        identifier,
        payload: {
          stripe_customer_id: customer.stripeCustomerId,
          value: String(creditsDeducted),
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
    customerId: customer.id,
    externalUserId: customer.externalUserId,
    modelId,
    inputTokens: safeIn,
    outputTokens: safeOut,
    providerCostUsd: valuation.providerCostUsd,
    creditsDeducted,
    billedUsd: valuation.billedUsd,
    marginUsd: valuation.marginUsd,
    stripeMeterEventId: stripeMeterEventId ?? undefined,
    latencyMs,
    status: "metered",
    createdAt: new Date().toISOString(),
  });

  const headers: Record<string, string> = {
    "X-Tokentill-Model": modelId,
    "X-Tokentill-Input-Tokens": String(safeIn),
    "X-Tokentill-Output-Tokens": String(safeOut),
    "X-Tokentill-Credits-Deducted": String(creditsDeducted),
    "X-Tokentill-Credits-Remaining": String(remainingCredits),
    "X-Tokentill-Provider-Cost-Usd": valuation.providerCostUsd.toFixed(6),
    "X-Tokentill-Billed-Usd": valuation.billedUsd.toFixed(6),
    "X-Tokentill-Margin-Usd": valuation.marginUsd.toFixed(6),
    "X-Tokentill-Stripe-Meter-Event": stripeMeterEventId ?? "local_only",
    "X-Tokentill-Latency-Ms": String(latencyMs),
  };

  if (topupUrl) {
    headers["X-Tokentill-Topup-Url"] = topupUrl;
  }

  await maybeLowBalance(project, customer.externalUserId, remainingCredits + creditsDeducted, remainingCredits);
  const topUp = await topUpIfLow(project, customer.externalUserId);
  if (topUp?.charged) {
    headers["X-Tokentill-Auto-Top-Up"] = String(topUp.credits);
    headers["X-Tokentill-Credits-Remaining"] = String(remainingCredits + (topUp.credits ?? 0));
  }

  return {
    telemetry: {
      modelId,
      inputTokens: safeIn,
      outputTokens: safeOut,
      providerCostUsd: valuation.providerCostUsd,
      billedUsd: valuation.billedUsd,
      marginUsd: valuation.marginUsd,
      marginPercent: valuation.marginPercent,
      creditsDeducted,
      remainingCredits,
      stripeMeterEventId,
      stripeNote,
      latencyMs,
    },
    headers,
  };
}

export interface LiveGeminiResult {
  text: string;
  imageDataUrl: string | null;
  imageOutputTokens: number;
  modelUsed: string;
  inputTokens: number;
  outputTokens: number;
  rawGeminiUsage: Record<string, unknown> | null;
  rawResponse: Record<string, unknown>;
}

const DEFAULT_GEMINI_CASCADE = [
  "gemini-3.1-flash-lite",
  "gemini-3.8-flash",
  "gemini-2.5-flash",
  "gemini-2.0-flash",
];

const DEFAULT_GEMINI_IMAGE_CASCADE = [
  "gemini-3.1-flash-lite-image",
  "gemini-3.1-flash-image",
  "gemini-2.5-flash-image",
];

/**
 * Calls the live Google Gemini REST API with automatic model cascade if a model returns 404.
 * Supports both text generation and multimodal image generation (mode: "image").
 */
export async function callLiveGemini({
  apiKey,
  model,
  prompt,
  mode = "text",
  rawBody,
  billableModels,
}: {
  apiKey: string;
  model?: string;
  prompt?: string;
  mode?: "text" | "image";
  rawBody?: Record<string, unknown>;
  /** Only these models may be called (the ones the website has prices for). */
  billableModels: string[];
}): Promise<LiveGeminiResult> {
  const cascade =
    mode === "image" ? DEFAULT_GEMINI_IMAGE_CASCADE : DEFAULT_GEMINI_CASCADE;

  const allowed = new Set(billableModels);
  const requested = model?.trim();
  // A named model is used as-is (never swapped for another); the fallback
  // cascade only applies when the caller didn't ask for a specific model.
  if (requested && !allowed.has(requested)) {
    throw new UnknownModelError(requested);
  }
  const candidates = requested ? [requested] : cascade.filter((m) => allowed.has(m));
  if (candidates.length === 0) {
    throw new UnknownModelError(cascade[0]);
  }

  let payload: Record<string, unknown>;
  if (rawBody && Array.isArray(rawBody.contents)) {
    const cleaned = { ...rawBody };
    delete cleaned.userId;
    delete cleaned.email;
    delete cleaned.model;
    delete cleaned.prompt;
    delete cleaned.mode;
    payload = cleaned;
  } else {
    const cleanPrompt = (prompt || "").trim();
    if (!cleanPrompt) {
      throw new Error("Provide a non-empty prompt or Gemini contents array.");
    }
    payload = {
      contents: [
        {
          role: "user",
          parts: [{ text: cleanPrompt }],
        },
      ],
    };
  }

  if (mode === "image") {
    const existingGenConfig =
      payload.generationConfig && typeof payload.generationConfig === "object"
        ? (payload.generationConfig as Record<string, unknown>)
        : {};
    payload = {
      ...payload,
      generationConfig: {
        ...existingGenConfig,
        responseModalities: ["TEXT", "IMAGE"],
      },
    };
  }

  let lastError = "Failed to call Google Gemini API.";

  for (const candidateModel of candidates) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      candidateModel
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const upstreamRes = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = (await upstreamRes.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;

    if (upstreamRes.ok) {
      const candidatesList = Array.isArray(data.candidates)
        ? (data.candidates as Array<{
            content?: {
              parts?: Array<{
                text?: string;
                inlineData?: { mimeType?: string; data?: string };
                inline_data?: { mime_type?: string; data?: string };
              }>;
            };
          }>)
        : [];
      const parts = candidatesList[0]?.content?.parts ?? [];
      const text = parts
        .map((p) => (typeof p?.text === "string" ? p.text : ""))
        .join("")
        .trim();

      let imageDataUrl: string | null = null;
      for (const part of parts) {
        const inline = part?.inlineData;
        const inlineSnake = part?.inline_data;
        if (inline && typeof inline.data === "string" && inline.data.length > 0) {
          const mime = inline.mimeType || "image/png";
          imageDataUrl = `data:${mime};base64,${inline.data}`;
          break;
        }
        if (
          inlineSnake &&
          typeof inlineSnake.data === "string" &&
          inlineSnake.data.length > 0
        ) {
          const mime = inlineSnake.mime_type || "image/png";
          imageDataUrl = `data:${mime};base64,${inlineSnake.data}`;
          break;
        }
      }

      const usageMeta =
        data.usageMetadata && typeof data.usageMetadata === "object"
          ? (data.usageMetadata as Record<string, unknown>)
          : null;

      const inputTokens = Number(usageMeta?.promptTokenCount ?? 0) || 0;
      const outputTokens = Number(usageMeta?.candidatesTokenCount ?? 0) || 0;

      let imageOutputTokens = 0;
      const candidatesDetails = usageMeta?.candidatesTokensDetails;
      if (Array.isArray(candidatesDetails)) {
        for (const item of candidatesDetails) {
          if (
            item &&
            typeof item === "object" &&
            String((item as { modality?: unknown }).modality ?? "").toUpperCase() ===
              "IMAGE"
          ) {
            imageOutputTokens +=
              Number((item as { tokenCount?: unknown }).tokenCount ?? 0) || 0;
          }
        }
      }

      return {
        text,
        imageDataUrl,
        imageOutputTokens,
        modelUsed: candidateModel,
        inputTokens,
        outputTokens,
        rawGeminiUsage: usageMeta,
        rawResponse: data,
      };
    }

    const errObj =
      data.error && typeof data.error === "object"
        ? (data.error as { message?: string })
        : null;
    lastError =
      errObj?.message || `Gemini API returned HTTP ${upstreamRes.status}`;

    // Cascade to next model on 404 or model-not-found / unsupported error
    if (
      upstreamRes.status === 404 ||
      (upstreamRes.status === 400 &&
        /not found|not supported|invalid model/i.test(lastError))
    ) {
      continue;
    }

    throw new Error(lastError);
  }

  throw new Error(lastError);
}
