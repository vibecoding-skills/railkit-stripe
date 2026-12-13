/**
 * @tokentill/node — Node.js SDK for Tokentill (prepaid AI usage billing on Stripe).
 *
 * Zero runtime dependencies. Uses the global `fetch` (Node 18+) and `node:crypto`.
 */
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export const DEFAULT_BASE_URL = "https://railkit-125289539446.asia-south1.run.app";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface TokentillOptions {
  /** Your website's secret key (`rk_proj_...`). Server-side only. Required for meter/balance/budget. */
  apiKey?: string;
  /** Your website's slug (the `data-project` value). Required for prices/checkout. */
  projectSlug?: string;
  /** API origin. Defaults to the hosted Tokentill API. */
  baseUrl?: string;
  /** Custom fetch implementation (defaults to global fetch). */
  fetch?: typeof fetch;
}

export interface MeterParams {
  /** Your app's ID for the signed-in end user (or their email). */
  userId: string;
  /** The model the request used, e.g. "gpt-4o-mini" or "gemini-2.5-flash". Must be priced on your website. */
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  /** Safe-retry key. Auto-generated (crypto.randomUUID) when omitted. */
  idempotencyKey?: string;
  /** Optional email, used in the top-up link. */
  email?: string;
}

export interface AutoTopUpResult {
  [key: string]: unknown;
}

export interface MeterSuccess {
  ok: true;
  blocked: false;
  projectSlug: string;
  userId: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  creditsDeducted: number;
  remainingCredits: number;
  providerCostUsd: number;
  billedUsd: number;
  marginUsd: number;
  marginPercent: number;
  stripeMeterEventId: string | null;
  stripeNote?: string;
  latencyMs: number;
  /** Hosted page where this user can buy more credits. */
  topupUrl: string;
  autoTopUp: AutoTopUpResult | null;
  /** The Idempotency-Key that was sent. */
  idempotencyKey: string;
  /** True when the API replayed a stored response for a repeated Idempotency-Key. */
  replayed: boolean;
}

export type BlockedCode = "insufficient_credits" | "customer_revoked" | "usage_limit" | "budget_exceeded";

export interface MeterBlocked {
  ok: false;
  blocked: true;
  /** 402 for insufficient_credits / customer_revoked, 429 for usage_limit / budget_exceeded. */
  status: 402 | 429;
  error: BlockedCode;
  message?: string;
  reason?: string;
  requiredCredits?: number;
  remainingCredits?: number;
  providerCostUsd?: number;
  billedUsd?: number;
  latencyMs?: number;
  /** Present on 402: send the user here (or open the widget) to buy credits. */
  topupUrl?: string;
  /** Present on usage_limit: seconds until the hourly cap frees up. */
  retryAfterSec?: number;
  idempotencyKey: string;
  replayed: boolean;
}

export type MeterResult = MeterSuccess | MeterBlocked;

export interface PricePack {
  id: string;
  name: string;
  credits: number;
  currency: string;
  amount: number;
  finalAmount: number;
}

export interface PricePlan {
  id: string;
  name: string;
  monthlyCredits: number;
  currency: string;
  amount: number;
  finalAmount: number;
}

export interface PriceQuote {
  country: string | null;
  currency: string;
  currencies: string[];
  region: { name: string; percentOff: number } | null;
  autoTopUpAvailable: boolean;
  packs: PricePack[];
  plans: PricePlan[];
}

export interface BalanceResult {
  project: {
    slug: string;
    name: string;
    domain: string;
    description?: string;
    faviconUrl: string;
    creditUnitName: string;
    creditPriceUsd: number;
    geoPppDiscountPercent?: number;
    packs: Array<{ id: string; name: string; credits: number; priceUsd: number; [key: string]: unknown }>;
  };
  pricing: PriceQuote;
  freeCredits: unknown;
  trialOffer: { credits: number; days: number } | null;
  autoTopUp: { thresholdCredits: number; credits: number } | null;
  userId: string | null;
  email: string | null;
  status: string;
  remainingCredits: number;
  creditsGranted: number;
  creditsUsed: number;
  topupUrl: string;
}

export interface CheckoutParams {
  /** Your user ID. Either userId or a valid email is required. */
  userId?: string;
  email?: string;
  name?: string;
  /** Credit pack to buy (defaults to the first pack). */
  packId?: string;
  /** Subscribe to a monthly plan instead of buying a pack. */
  planId?: string;
  /** ISO country code, used for regional pricing (e.g. "IN", "DE"). */
  country?: string;
  currency?: string;
  /** Where to send the buyer after checkout. Must be on your website's domain. */
  returnUrl?: string;
  /** Save the card and re-buy this pack when the balance drops below this many credits. */
  autoTopUpBelow?: number;
}

export interface CheckoutResult {
  /** Stripe Checkout URL — redirect the buyer here. */
  url: string;
  sessionId: string;
  customerId: string;
  stripeCustomerId: string;
  currency: string;
  amount?: number;
  regionalDiscount?: { name: string; percentOff: number } | null;
  autoTopUp?: boolean;
  plan?: string;
}

export interface BudgetResult {
  userId: string;
  monthlyCredits: number;
  usedThisMonth: number;
}

export interface UsageCounts {
  inputTokens: number;
  outputTokens: number;
}

export interface WithMeteringResult<T> {
  result: T;
  billing: MeterResult;
}

export type WebhookEventType =
  | "credits.purchased"
  | "balance.low"
  | "topup.succeeded"
  | "topup.failed"
  | "buyer.flagged"
  | "trial.started"
  | "test";

export interface WebhookEvent<D = Record<string, unknown>> {
  id: string;
  type: WebhookEventType | (string & {});
  /** Unix seconds. */
  created: number;
  /** Your website slug. */
  website: string;
  data: D;
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class TokentillError extends Error {
  /** HTTP status (0 for network errors). */
  readonly status: number;
  /** Machine-readable code, e.g. "model_not_priced", "invalid_api_key", "idempotency_key_in_use". */
  readonly code: string;
  /** Parsed response body, if any. */
  readonly body: unknown;

  constructor(message: string, status: number, code: string, body?: unknown) {
    super(message);
    this.name = "TokentillError";
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

export class TokentillSignatureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TokentillSignatureError";
  }
}

// ---------------------------------------------------------------------------
// Usage extraction
// ---------------------------------------------------------------------------

function num(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

/**
 * Pull token counts from an LLM response. Supports:
 * - `{ usage: { inputTokens, outputTokens } }` (Tokentill / generic)
 * - OpenAI: `{ usage: { prompt_tokens, completion_tokens } }` and Responses API `input_tokens/output_tokens`
 * - Anthropic: `{ usage: { input_tokens, output_tokens } }`
 * - Gemini: `{ usageMetadata: { promptTokenCount, candidatesTokenCount } }` (also nested under `.response`)
 * - Vercel AI SDK: `{ usage: { promptTokens, completionTokens } }`
 */
export function extractUsage(res: unknown): UsageCounts | null {
  if (!res || typeof res !== "object") return null;
  const r = res as Record<string, unknown>;
  const u = r.usage as Record<string, unknown> | undefined;
  if (u && typeof u === "object") {
    const input = num(u.inputTokens) ?? num(u.prompt_tokens) ?? num(u.input_tokens) ?? num(u.promptTokens);
    const output = num(u.outputTokens) ?? num(u.completion_tokens) ?? num(u.output_tokens) ?? num(u.completionTokens);
    if (input !== undefined || output !== undefined) return { inputTokens: input ?? 0, outputTokens: output ?? 0 };
  }
  const m = r.usageMetadata as Record<string, unknown> | undefined;
  if (m && typeof m === "object") {
    const input = num(m.promptTokenCount);
    const output = (num(m.candidatesTokenCount) ?? 0) + (num(m.thoughtsTokenCount) ?? 0);
    if (input !== undefined || output > 0) return { inputTokens: input ?? 0, outputTokens: output };
  }
  // @google/genai / older SDKs wrap the payload in `.response`
  if (r.response && typeof r.response === "object") return extractUsage(r.response);
  return null;
}

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

export class Tokentill {
  readonly baseUrl: string;
  readonly projectSlug?: string;
  private readonly apiKey?: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: TokentillOptions = {}) {
    this.apiKey = options.apiKey;
    this.projectSlug = options.projectSlug;
    this.baseUrl = (options.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, "");
    const f = options.fetch ?? (globalThis as { fetch?: typeof fetch }).fetch;
    if (!f) throw new Error("Tokentill: global fetch is not available. Use Node 18+ or pass options.fetch.");
    this.fetchImpl = f;
  }

  private requireKey(): string {
    if (!this.apiKey) throw new TokentillError("Tokentill: apiKey (rk_proj_...) is required for this call.", 0, "missing_api_key");
    return this.apiKey;
  }

  private requireSlug(): string {
    if (!this.projectSlug) throw new TokentillError("Tokentill: projectSlug is required for this call.", 0, "missing_project_slug");
    return this.projectSlug;
  }

  private async request(
    method: "GET" | "POST",
    path: string,
    opts: { body?: unknown; auth?: boolean; headers?: Record<string, string> } = {}
  ): Promise<{ status: number; data: unknown; headers: Headers }> {
    const headers: Record<string, string> = { Accept: "application/json", ...opts.headers };
    if (opts.auth) headers["x-api-key"] = this.requireKey();
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      });
    } catch (err) {
      throw new TokentillError(
        `Tokentill: network error calling ${path}: ${err instanceof Error ? err.message : String(err)}`,
        0,
        "network_error"
      );
    }
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    return { status: res.status, data, headers: res.headers };
  }

  private toError(status: number, data: unknown, path: string): TokentillError {
    const d = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
    const rawErr = typeof d.error === "string" ? d.error : (d.error as { code?: string; message?: string } | undefined)?.code;
    const message =
      (typeof d.message === "string" && d.message) ||
      (typeof d.error === "object" && d.error && (d.error as { message?: string }).message) ||
      (typeof d.error === "string" && d.error) ||
      `Tokentill: ${path} failed with HTTP ${status}`;
    // Some endpoints put a human sentence in `error`; only treat snake_case values as codes.
    const code = rawErr && /^[a-z0-9_]+$/.test(rawErr) ? rawErr : `http_${status}`;
    return new TokentillError(String(message), status, code, data);
  }

  /**
   * Record token usage for a user and deduct credits.
   *
   * Never throws for a *blocked* request: HTTP 402 (insufficient_credits, customer_revoked)
   * and 429 (usage_limit, budget_exceeded) come back as `{ blocked: true, ... }` so you can
   * show the top-up widget. Any other non-2xx throws `TokentillError`.
   */
  async meter(params: MeterParams): Promise<MeterResult> {
    const idempotencyKey = params.idempotencyKey || randomUUID();
    const { status, data, headers } = await this.request("POST", "/api/v1/meter", {
      auth: true,
      headers: { "Idempotency-Key": idempotencyKey },
      body: {
        userId: params.userId,
        ...(params.email ? { email: params.email } : {}),
        modelId: params.modelId,
        inputTokens: params.inputTokens,
        outputTokens: params.outputTokens,
      },
    });
    const replayed = headers.get("idempotent-replayed") === "true";
    if (status === 402 || status === 429) {
      const d = (data ?? {}) as Record<string, unknown>;
      const retryHeader = Number(headers.get("retry-after"));
      return {
        ...(d as object),
        ok: false,
        blocked: true,
        status,
        error: (typeof d.error === "string" ? d.error : status === 402 ? "insufficient_credits" : "usage_limit") as BlockedCode,
        ...(d.retryAfterSec === undefined && retryHeader > 0 ? { retryAfterSec: retryHeader } : {}),
        idempotencyKey,
        replayed,
      } as MeterBlocked;
    }
    if (status < 200 || status >= 300) throw this.toError(status, data, "/api/v1/meter");
    return { ...(data as object), ok: true, blocked: false, idempotencyKey, replayed } as MeterSuccess;
  }

  /** A user's credit balance, plus your website's packs, pricing and top-up link. Uses the secret key. */
  async balance(userId: string, opts: { country?: string; currency?: string } = {}): Promise<BalanceResult> {
    const q = new URLSearchParams({ userId });
    if (opts.country) q.set("country", opts.country);
    if (opts.currency) q.set("currency", opts.currency);
    const path = `/api/v1/balance?${q}`;
    const { status, data } = await this.request("GET", path, { auth: true });
    if (status < 200 || status >= 300) throw this.toError(status, data, "/api/v1/balance");
    return data as BalanceResult;
  }

  /** What a buyer in a given country / currency pays for each pack and plan. Public; needs projectSlug. */
  async prices(opts: { country?: string; currency?: string } = {}): Promise<PriceQuote> {
    const q = new URLSearchParams({ projectSlug: this.requireSlug() });
    if (opts.country) q.set("country", opts.country);
    if (opts.currency) q.set("currency", opts.currency);
    const { status, data } = await this.request("GET", `/api/v1/prices?${q}`);
    if (status < 200 || status >= 300) throw this.toError(status, data, "/api/v1/prices");
    return data as PriceQuote;
  }

  /** Create a Stripe Checkout link to buy a credit pack (or subscribe to a plan). Needs projectSlug. */
  async checkout(params: CheckoutParams): Promise<CheckoutResult> {
    const { status, data } = await this.request("POST", "/api/v1/checkout", {
      body: { projectSlug: this.requireSlug(), ...params },
    });
    if (status < 200 || status >= 300) throw this.toError(status, data, "/api/v1/checkout");
    return data as CheckoutResult;
  }

  /** Cap how many credits a user may spend per calendar month (UTC). 0 removes the cap. Uses the secret key. */
  async setBudget(userId: string, monthlyCredits: number): Promise<BudgetResult> {
    const { status, data } = await this.request("POST", "/api/v1/budget", {
      auth: true,
      body: { userId, monthlyCredits },
    });
    if (status < 200 || status >= 300) throw this.toError(status, data, "/api/v1/budget");
    return data as BudgetResult;
  }

  /**
   * Run an LLM call, read its token usage, and meter it.
   *
   * `fn` should return the provider's response object. Usage is read from
   * `usage.inputTokens/outputTokens`, OpenAI `usage.prompt_tokens/completion_tokens`,
   * or Gemini `usageMetadata.promptTokenCount/candidatesTokenCount`.
   *
   * Tip: call `balance()` first (or rely on a previous `blocked` result) if you want to
   * refuse the request *before* spending provider tokens.
   */
  async withMetering<T>(
    userId: string,
    modelId: string,
    fn: () => Promise<T>,
    opts: { idempotencyKey?: string; usage?: (result: T) => UsageCounts | null } = {}
  ): Promise<WithMeteringResult<T>> {
    const result = await fn();
    const usage = opts.usage ? opts.usage(result) : extractUsage(result);
    if (!usage) {
      throw new TokentillError(
        "Tokentill.withMetering: could not find token usage on the result. Pass opts.usage to extract it.",
        0,
        "usage_not_found"
      );
    }
    const billing = await this.meter({
      userId,
      modelId,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      idempotencyKey: opts.idempotencyKey,
    });
    return { result, billing };
  }

  /**
   * Verify a Tokentill webhook and return the parsed event.
   *
   * Header: `Tokentill-Signature: t=<unix>,v1=<hex HMAC-SHA256(secret, "<t>.<rawBody>")>`.
   * Pass the *raw* request body string, exactly as received. Throws `TokentillSignatureError`
   * when the header is malformed, the signature does not match, or the timestamp is older
   * than `toleranceSec` (default 300s; pass 0 to skip the age check).
   */
  static verifyWebhook<D = Record<string, unknown>>(
    rawBody: string,
    signatureHeader: string | null | undefined,
    secret: string,
    toleranceSec = 300
  ): WebhookEvent<D> {
    if (!signatureHeader) throw new TokentillSignatureError("Missing Tokentill-Signature header.");
    if (!secret) throw new TokentillSignatureError("Missing webhook secret.");
    let t = "";
    const v1s: string[] = [];
    for (const part of signatureHeader.split(",")) {
      const idx = part.indexOf("=");
      if (idx < 0) continue;
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (k === "t") t = v;
      else if (k === "v1") v1s.push(v);
    }
    if (!/^\d+$/.test(t) || v1s.length === 0) throw new TokentillSignatureError("Malformed Tokentill-Signature header.");
    if (toleranceSec > 0 && Math.abs(Math.floor(Date.now() / 1000) - Number(t)) > toleranceSec) {
      throw new TokentillSignatureError("Webhook timestamp is outside the tolerance window.");
    }
    const expected = Buffer.from(createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex"), "utf8");
    const ok = v1s.some((sig) => {
      const given = Buffer.from(sig, "utf8");
      return given.length === expected.length && timingSafeEqual(given, expected);
    });
    if (!ok) throw new TokentillSignatureError("Webhook signature does not match.");
    try {
      return JSON.parse(rawBody) as WebhookEvent<D>;
    } catch {
      throw new TokentillSignatureError("Webhook body is not valid JSON.");
    }
  }

  /** Sign a payload the way Tokentill does (useful for tests). */
  static signWebhook(rawBody: string, secret: string, t = Math.floor(Date.now() / 1000)): string {
    const v1 = createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
    return `t=${t},v1=${v1}`;
  }
}

export default Tokentill;
