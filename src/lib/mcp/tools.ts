import { activePromo, getRemainingCredits } from "@/lib/credits";
import { modelName, projectModelPrice, UnknownModelError, valueTokens } from "@/lib/models";
import { quote } from "@/lib/pricing";
import { getAppUrl } from "@/lib/stripe";
import { findProjectCustomer } from "@/lib/store";
import type { Project } from "@/lib/types";
import { POST as meterPOST } from "@/app/api/v1/meter/route";
import { POST as checkoutPOST } from "@/app/api/v1/checkout/route";

/** MCP tool result: text content, isError on failure. */
export interface ToolResult {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}

export interface ToolContext {
  project: Project;
  apiKey: string;
  /** Trusted origin of this deployment (never taken from the client's Origin header). */
  origin: string;
}

export class ToolArgError extends Error {}

type Args = Record<string, unknown>;

interface ToolDef {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: Record<string, boolean>;
  run: (args: Args, ctx: ToolContext) => Promise<ToolResult>;
}

function ok(result: unknown): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
}

function fail(result: unknown): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }], isError: true };
}

function str(args: Args, key: string, required: true): string;
function str(args: Args, key: string, required?: false): string | undefined;
function str(args: Args, key: string, required = false): string | undefined {
  const v = args[key];
  if (v === undefined || v === null || v === "") {
    if (required) throw new ToolArgError(`"${key}" is required.`);
    return undefined;
  }
  if (typeof v !== "string") throw new ToolArgError(`"${key}" must be a string.`);
  const t = v.trim();
  if (required && !t) throw new ToolArgError(`"${key}" is required.`);
  if (t.length > 255) throw new ToolArgError(`"${key}" is too long.`);
  return t || undefined;
}

function tokens(args: Args, key: string): number {
  const v = args[key];
  if (v === undefined || v === null) throw new ToolArgError(`"${key}" is required.`);
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new ToolArgError(`"${key}" must be a non-negative number.`);
  return Math.floor(n);
}

/** Origin a server-side tool may call itself on: env-configured, else this request's own URL. */
export function trustedOrigin(req: Request): string {
  // A header-less copy keeps getAppUrl from trusting a client-sent Origin / Host override.
  return getAppUrl(new Request(req.url));
}

/** Calls one of our own route handlers in-process and returns its status and JSON body. */
async function callRoute(
  handler: (req: Request) => Promise<Response>,
  url: string,
  body: unknown,
  headers: Record<string, string>
): Promise<{ status: number; body: unknown }> {
  const res = await handler(
    new Request(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    })
  );
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = { error: "Empty or non-JSON response" };
  }
  return { status: res.status, body: json };
}

const userIdProp = {
  type: "string",
  description: "Your end user's stable ID in your own system (or their email).",
  maxLength: 255,
};

export const TOOLS: ToolDef[] = [
  {
    name: "get_website",
    title: "Get website",
    description:
      "Describe the Tokentill website this API key belongs to: name, slug, credit unit and price, priced models, credit packs and monthly plans.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run(_args, { project }) {
      return ok({
        name: project.name,
        slug: project.slug,
        websiteUrl: project.websiteUrl,
        creditUnitName: project.creditUnitName,
        creditPriceUsd: project.creditPriceUsd,
        targetMarginPercent: project.targetMarginPercent,
        trialCredits: project.trialCredits ?? 0,
        models: project.selectedModelIds.map((id) => ({
          id,
          name: modelName(id),
          price: projectModelPrice(project, id),
        })),
        packs: project.packs.map((p) => ({ id: p.id, name: p.name, credits: p.credits, priceUsd: p.priceUsd })),
        plans: (project.plans ?? [])
          .filter((p) => p.active)
          .map((p) => ({ id: p.id, name: p.name, monthlyCredits: p.monthlyCredits, priceUsd: p.priceUsd })),
      });
    },
  },
  {
    name: "get_prices",
    title: "Get prices",
    description:
      "Price quote for this website's credit packs and monthly plans, for a buyer in a given country and currency (regional discounts applied).",
    inputSchema: {
      type: "object",
      properties: {
        country: { type: "string", description: "Buyer's ISO 3166-1 alpha-2 country code, e.g. US, IN, DE." },
        currency: { type: "string", description: "Preferred ISO 4217 currency, e.g. usd, eur, inr. Falls back to the country's currency or USD." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    async run(args, { project }) {
      return ok(quote(project, str(args, "country") ?? null, str(args, "currency") ?? null));
    },
  },
  {
    name: "get_balance",
    title: "Get balance",
    description: "A user's credit balance on this website: remaining credits, free (trial/bonus) credits, plan and auto top-up.",
    inputSchema: {
      type: "object",
      properties: { userId: userIdProp },
      required: ["userId"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    async run(args, { project }) {
      const userId = str(args, "userId", true);
      const c = findProjectCustomer(project.id, userId);
      if (!c) {
        return ok({
          userId,
          found: false,
          remainingCredits: 0,
          creditUnitName: project.creditUnitName,
          note: project.trialCredits
            ? `New users get ${project.trialCredits} free ${project.creditUnitName} on their first metered request.`
            : "This user has no balance yet.",
        });
      }
      const promo = activePromo(c);
      return ok({
        userId: c.externalUserId,
        found: true,
        status: c.status,
        remainingCredits: getRemainingCredits(c),
        creditUnitName: project.creditUnitName,
        freeCredits: promo.credits,
        freeCreditsExpireAt: promo.nextExpiry,
        currency: c.currency,
        plan: c.plan ? { name: c.plan.name, status: c.plan.status, currentPeriodEnd: c.plan.currentPeriodEnd } : null,
        autoTopUp: c.autoTopUp?.enabled
          ? {
              enabled: true,
              credits: c.autoTopUp.credits,
              thresholdCredits: c.autoTopUp.thresholdCredits,
              currency: c.autoTopUp.currency,
            }
          : { enabled: false },
        monthlyBudgetCredits: c.monthlyBudgetCredits ?? null,
      });
    },
  },
  {
    name: "estimate_cost",
    title: "Estimate cost",
    description:
      "How many credits (and USD) a model call would cost at this website's pricing. Does not charge anyone.",
    inputSchema: {
      type: "object",
      properties: {
        modelId: { type: "string", description: "Model ID priced on this website (see get_website), e.g. gpt-4o-mini." },
        inputTokens: { type: "integer", minimum: 0, description: "Prompt / input tokens." },
        outputTokens: { type: "integer", minimum: 0, description: "Completion / output tokens." },
      },
      required: ["modelId", "inputTokens", "outputTokens"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    async run(args, { project }) {
      const modelId = str(args, "modelId", true);
      const inputTokens = tokens(args, "inputTokens");
      const outputTokens = tokens(args, "outputTokens");
      const price = projectModelPrice(project, modelId);
      if (!price) {
        return fail({
          error: "model_not_priced",
          message: new UnknownModelError(modelId).message,
          pricedModels: project.selectedModelIds,
        });
      }
      const v = valueTokens({
        modelId,
        inputTokens,
        outputTokens,
        targetMarginPercent: project.targetMarginPercent,
        creditPriceUsd: project.creditPriceUsd,
        price,
      });
      return ok({
        modelId: v.modelId,
        modelName: v.modelName,
        inputTokens: v.inputTokens,
        outputTokens: v.outputTokens,
        credits: v.creditsRequired,
        creditUnitName: project.creditUnitName,
        billedUsd: v.billedUsd,
        providerCostUsd: v.providerCostUsd,
        marginPercent: v.marginPercent,
      });
    },
  },
  {
    name: "meter_usage",
    title: "Meter usage",
    description:
      "Charge a user for one model call: deducts credits from their balance and records a Stripe meter event. Same as POST /api/v1/meter. Pass idempotencyKey so retries never charge twice.",
    inputSchema: {
      type: "object",
      properties: {
        userId: userIdProp,
        modelId: { type: "string", description: "Model the call used (must be priced on this website)." },
        inputTokens: { type: "integer", minimum: 0, description: "Prompt / input tokens." },
        outputTokens: { type: "integer", minimum: 0, description: "Completion / output tokens." },
        idempotencyKey: { type: "string", maxLength: 255, description: "Unique key for this call; a repeat returns the first result." },
      },
      required: ["userId", "modelId", "inputTokens", "outputTokens"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    async run(args, { apiKey, origin }) {
      const body = {
        userId: str(args, "userId", true),
        modelId: str(args, "modelId", true),
        inputTokens: tokens(args, "inputTokens"),
        outputTokens: tokens(args, "outputTokens"),
      };
      const idem = str(args, "idempotencyKey");
      const r = await callRoute(meterPOST, `${origin}/api/v1/meter`, body, {
        "x-api-key": apiKey,
        ...(idem ? { "idempotency-key": idem } : {}),
      });
      const result = { httpStatus: r.status, ...(r.body as object) };
      return r.status >= 400 ? fail(result) : ok(result);
    },
  },
  {
    name: "create_checkout_link",
    title: "Create checkout link",
    description:
      "Create a Stripe Checkout link for a user to buy a credit pack (or subscribe to a monthly plan) on this website.",
    inputSchema: {
      type: "object",
      properties: {
        userId: userIdProp,
        email: { type: "string", description: "Buyer's email. Required if userId is not given." },
        packId: { type: "string", description: "Credit pack ID (see get_website). Defaults to the first pack." },
        planId: { type: "string", description: "Monthly plan ID to subscribe to instead of buying a pack." },
        country: { type: "string", description: "Buyer's ISO country code, for regional pricing." },
        currency: { type: "string", description: "Preferred currency, e.g. usd, eur, inr." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run(args, { project, origin }) {
      const userId = str(args, "userId");
      const email = str(args, "email");
      if (!userId && !email) throw new ToolArgError('Provide "userId" or "email".');
      const body = {
        projectSlug: project.slug,
        userId,
        email,
        packId: str(args, "packId"),
        planId: str(args, "planId"),
        country: str(args, "country"),
        currency: str(args, "currency"),
      };
      const r = await callRoute(checkoutPOST, `${origin}/api/v1/checkout`, body, {});
      const b = (r.body ?? {}) as Record<string, unknown>;
      if (r.status >= 400 || !b.url) return fail({ httpStatus: r.status, error: b.error ?? "Checkout failed" });
      // Only what an agent needs; Stripe customer/session IDs stay internal.
      return ok({
        url: b.url,
        currency: b.currency,
        ...(b.plan ? { plan: b.plan } : { amount: b.amount, regionalDiscount: b.regionalDiscount ?? null }),
      });
    },
  },
];

export function listTools() {
  return TOOLS.map(({ name, title, description, inputSchema, annotations }) => ({
    name,
    title,
    description,
    inputSchema,
    ...(annotations ? { annotations } : {}),
  }));
}

export function findTool(name: string): ToolDef | undefined {
  return TOOLS.find((t) => t.name === name);
}
