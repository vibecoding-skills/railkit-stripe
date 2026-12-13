import { CURRENCIES, roundPrice } from "@/lib/currency";
export interface AIModelSpec {
  id: string;
  name: string;
  provider: "Google" | "OpenAI" | "Anthropic";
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
