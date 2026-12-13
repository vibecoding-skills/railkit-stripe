import { CURRENCIES, roundPrice } from "@/lib/currency";
export interface AIModelSpec {
  id: string;
  name: string;
  provider: "Google" | "OpenAI" | "Anthropic" | "DeepSeek" | "Qwen" | "Mistral" | "xAI" | "Moonshot" | "Meta";
  inputCostPer1MUsd: number;
  outputCostPer1MUsd: number;
  contextWindow: string;
  tier: "fast" | "balanced" | "flagship";
}

/**
 * Providers' published list prices, used only to pre-fill a website's price
 * table. Owners can edit them (Pricing tab); billing always uses the website's
 * own `modelPrices` when set.
 */
export const AI_MODELS: AIModelSpec[] = [
  // Latest models (list prices per 1M tokens, December 2026).
  { id: "deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash", provider: "DeepSeek", inputCostPer1MUsd: 0.05, outputCostPer1MUsd: 0.48, contextWindow: "128K", tier: "fast" },
  { id: "qwen4-max", name: "Qwen4 Max", provider: "Qwen", inputCostPer1MUsd: 1.425, outputCostPer1MUsd: 4.275, contextWindow: "256K", tier: "balanced" },
  { id: "mistral-large-4", name: "Mistral Large 4", provider: "Mistral", inputCostPer1MUsd: 0.7, outputCostPer1MUsd: 2.1, contextWindow: "256K", tier: "balanced" },
  { id: "grok-4.7", name: "Grok 4.7", provider: "xAI", inputCostPer1MUsd: 2, outputCostPer1MUsd: 6, contextWindow: "256K", tier: "balanced" },
  { id: "kimi-k3.1-pro", name: "Kimi K3.1 Pro", provider: "Moonshot", inputCostPer1MUsd: 0.253, outputCostPer1MUsd: 8.1, contextWindow: "256K", tier: "balanced" },
  { id: "llama-4-maverick", name: "Llama 4 Maverick", provider: "Meta", inputCostPer1MUsd: 0.35, outputCostPer1MUsd: 1, contextWindow: "1M", tier: "fast" },
  {
    id: "gpt-6.3-astra",
    name: "GPT-6.3 Astra",
    provider: "OpenAI",
    inputCostPer1MUsd: 8,
    outputCostPer1MUsd: 40,
    contextWindow: "1M",
    tier: "flagship",
  },
  {
    id: "gpt-6.2-sol",
    name: "GPT-6.2 Sol",
    provider: "OpenAI",
    inputCostPer1MUsd: 2,
    outputCostPer1MUsd: 10,
    contextWindow: "1M",
    tier: "balanced",
  },
  {
    id: "gpt-6.1-terra",
    name: "GPT-6.1 Terra",
    provider: "OpenAI",
    inputCostPer1MUsd: 1,
    outputCostPer1MUsd: 5,
    contextWindow: "1M",
    tier: "balanced",
  },
  {
    id: "gpt-6-luna",
    name: "GPT-6 Luna",
    provider: "OpenAI",
    inputCostPer1MUsd: 0.1,
    outputCostPer1MUsd: 0.5,
    contextWindow: "400K",
    tier: "fast",
  },
  {
    id: "gemini-4-carbon",
    name: "Gemini 4 Carbon",
    provider: "Google",
    inputCostPer1MUsd: 4,
    outputCostPer1MUsd: 20,
    contextWindow: "2M",
    tier: "flagship",
  },
  {
    id: "gemini-4-neon",
    name: "Gemini 4 Neon",
    provider: "Google",
    inputCostPer1MUsd: 3,
    outputCostPer1MUsd: 15,
    contextWindow: "1M",
    tier: "balanced",
  },
  {
    id: "gemini-4-hydrogen",
    name: "Gemini 4 Hydrogen",
    provider: "Google",
    inputCostPer1MUsd: 1.5,
    outputCostPer1MUsd: 7.5,
    contextWindow: "1M",
    tier: "fast",
  },
  {
    id: "gemini-nano-banana-3",
    name: "Nano Banana 3 (image)",
    provider: "Google",
    inputCostPer1MUsd: 1.5,
    outputCostPer1MUsd: 30,
    contextWindow: "Image",
    tier: "balanced",
  },
  {
    id: "claude-fable-5.2",
    name: "Claude Fable 5.2",
    provider: "Anthropic",
    inputCostPer1MUsd: 8,
    outputCostPer1MUsd: 40,
    contextWindow: "1M",
    tier: "flagship",
  },
  {
    id: "claude-opus-5.5",
    name: "Claude Opus 5.5",
    provider: "Anthropic",
    inputCostPer1MUsd: 4,
    outputCostPer1MUsd: 20,
    contextWindow: "1M",
    tier: "flagship",
  },
  {
    id: "claude-sonnet-5.5",
    name: "Claude Sonnet 5.5",
    provider: "Anthropic",
    inputCostPer1MUsd: 2,
    outputCostPer1MUsd: 10,
    contextWindow: "1M",
    tier: "balanced",
  },
  {
    id: "claude-haiku-5.5",
    name: "Claude Haiku 5.5",
    provider: "Anthropic",
    inputCostPer1MUsd: 0.1,
    outputCostPer1MUsd: 0.5,
    contextWindow: "200K",
    tier: "fast",
  },
  {
    id: "gemini-3.1-flash-lite",
    name: "Gemini 3.1 Flash-Lite",
    provider: "Google",
    inputCostPer1MUsd: 0.25,
    outputCostPer1MUsd: 1.5,
    contextWindow: "1M",
    tier: "fast",
  },
  {
    id: "gemini-3.1-flash-lite-image",
    name: "Gemini 3.1 Flash-Lite Image",
    provider: "Google",
    inputCostPer1MUsd: 0.25,
    outputCostPer1MUsd: 30.0,
    contextWindow: "1M · Image",
    tier: "fast",
  },
  {
    id: "gemini-3.8-flash",
    name: "Gemini 3.8 Flash",
    provider: "Google",
    inputCostPer1MUsd: 0.75,
    outputCostPer1MUsd: 3.75,
    contextWindow: "1M",
    tier: "balanced",
  },
  {
    id: "gpt-4o-mini",
    name: "GPT-4o mini",
    provider: "OpenAI",
    inputCostPer1MUsd: 0.15,
    outputCostPer1MUsd: 0.6,
    contextWindow: "128K",
    tier: "fast",
  },
  {
    id: "gpt-4o",
    name: "GPT-4o",
    provider: "OpenAI",
    inputCostPer1MUsd: 2.5,
    outputCostPer1MUsd: 10.0,
    contextWindow: "128K",
    tier: "flagship",
  },
  {
    id: "claude-3.7-sonnet",
    name: "Claude 3.7 Sonnet",
    provider: "Anthropic",
    inputCostPer1MUsd: 3.0,
    outputCostPer1MUsd: 15.0,
    contextWindow: "200K",
    tier: "flagship",
  },
];

/** Suggested defaults shown in the "Add website" form; the owner can change them. */
export const SUGGESTED_CREDIT_PRICE_USD = 0.001; // 1,000 credits per $1
export const SUGGESTED_PACK_PRICES_USD = [10, 49, 199];
export const PACK_NAMES = ["Starter", "Growth", "Scale"];
export const DEFAULT_MODEL_IDS = [
  "gemini-3.1-flash-lite-image",
  "gemini-3.1-flash-lite",
  "gpt-4o-mini",
];

export interface ModelPrice {
  inputPer1MUsd: number;
  outputPer1MUsd: number;
}

export class UnknownModelError extends Error {
  constructor(public modelId: string) {
    super(
      `Model "${modelId}" has no price set for this website. Add it under Pricing in the Tokentill dashboard.`
    );
  }
}

/** Any model an owner adds themselves (DeepSeek, Qwen, a fine-tune…): a plain id. */
export const CUSTOM_MODEL_ID = /^[a-z0-9][a-z0-9._:/-]{0,79}$/i;

export function isKnownOrCustomModelId(id: unknown): id is string {
  return typeof id === "string" && (!!findModel(id) || CUSTOM_MODEL_ID.test(id));
}

export function findModel(modelId: string): AIModelSpec | undefined {
  return AI_MODELS.find((m) => m.id === modelId);
}

export function modelName(modelId: string): string {
  return findModel(modelId)?.name ?? modelId;
}

export function listPrice(modelId: string): ModelPrice | null {
  const m = findModel(modelId);
  return m ? { inputPer1MUsd: m.inputCostPer1MUsd, outputPer1MUsd: m.outputCostPer1MUsd } : null;
}

/**
 * The price a website pays for a model: its own override, else the provider
 * list price — but only for models the website has enabled. Null = not billable.
 */
export function projectModelPrice(
  project: { selectedModelIds: string[]; modelPrices?: Record<string, ModelPrice> },
  modelId: string
): ModelPrice | null {
  if (!project.selectedModelIds.includes(modelId)) return null;
  return project.modelPrices?.[modelId] ?? listPrice(modelId);
}

export interface TokenValuationInput {
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  targetMarginPercent: number;
  creditPriceUsd: number;
  price: ModelPrice;
}

export interface TokenValuationResult {
  modelId: string;
  modelName: string;
  inputTokens: number;
  outputTokens: number;
  providerCostUsd: number;
  billedUsd: number;
  marginUsd: number;
  marginPercent: number;
  creditsRequired: number;
}

export function valueTokens({
  modelId,
  inputTokens,
  outputTokens,
  targetMarginPercent,
  creditPriceUsd,
  price,
}: TokenValuationInput): TokenValuationResult {
  if (!(creditPriceUsd > 0)) throw new Error("Credit price must be greater than zero.");
  const safeIn = Math.max(0, Math.floor(Number(inputTokens) || 0));
  const safeOut = Math.max(0, Math.floor(Number(outputTokens) || 0));
  const margin = Math.max(5, Math.min(95, Number(targetMarginPercent)));

  const providerCostUsd =
    (safeIn / 1_000_000) * price.inputPer1MUsd + (safeOut / 1_000_000) * price.outputPer1MUsd;
  const rawBilledUsd = providerCostUsd / (1 - margin / 100);
  const creditsRequired = Math.max(1, Math.ceil(rawBilledUsd / creditPriceUsd));
  const billedUsd = creditsRequired * creditPriceUsd;
  const marginUsd = billedUsd - providerCostUsd;

  return {
    modelId,
    modelName: modelName(modelId),
    inputTokens: safeIn,
    outputTokens: safeOut,
    providerCostUsd: Number(providerCostUsd.toFixed(6)),
    billedUsd: Number(billedUsd.toFixed(6)),
    marginUsd: Number(marginUsd.toFixed(6)),
    marginPercent: Number((billedUsd > 0 ? (marginUsd / billedUsd) * 100 : 0).toFixed(1)),
    creditsRequired,
  };
}

export interface ModelRateCard {
  modelId: string;
  modelName: string;
  inputPer1MUsd: number;
  outputPer1MUsd: number;
  creditsPer1KInput: number;
  creditsPer1KOutput: number;
}

export function computeModelRateCard(
  modelId: string,
  price: ModelPrice,
  targetMarginPercent: number,
  creditPriceUsd: number
): ModelRateCard {
  const multiplier = 1 / (1 - Math.max(5, Math.min(95, targetMarginPercent)) / 100);
  const per1K = (per1M: number) => Number(((per1M * multiplier) / 1000 / creditPriceUsd).toFixed(3));
  return {
    modelId,
    modelName: modelName(modelId),
    inputPer1MUsd: price.inputPer1MUsd,
    outputPer1MUsd: price.outputPer1MUsd,
    creditsPer1KInput: per1K(price.inputPer1MUsd),
    creditsPer1KOutput: per1K(price.outputPer1MUsd),
  };
}

/** Credit packs priced in USD and converted to every supported currency at the given rates. */
export function buildCreditPacks(
  packPricesUsd: number[],
  creditPriceUsd: number,
  rates: Record<string, number>,
  geoPppDiscountPercent: number
) {
  const ppp = 1 - Math.max(0, Math.min(70, geoPppDiscountPercent)) / 100;
  return packPricesUsd.map((priceUsd, i) => {
    const prices: Record<string, number> = { usd: priceUsd };
    for (const c of CURRENCIES) {
      if (c === "usd") continue;
      const r = rates[c.toUpperCase()];
      if (r > 0) prices[c] = roundPrice(priceUsd * r, c);
    }
    return {
      id: ["starter", "growth", "scale"][i] ?? `pack_${i + 1}`,
      name: PACK_NAMES[i] ?? `Pack ${i + 1}`,
      credits: Math.round(priceUsd / creditPriceUsd),
      priceUsd,
      priceEur: prices.eur,
      priceGbp: prices.gbp,
      priceInr: prices.inr,
      prices,
      priceInrAfterPpp: Math.round(prices.inr * ppp),
    };
  });
}
