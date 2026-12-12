export interface AIModelSpec {
  id: string;
  name: string;
  provider: "Google" | "OpenAI" | "Anthropic";
  inputCostPer1MUsd: number;
  outputCostPer1MUsd: number;
  contextWindow: string;
  tier: "fast" | "balanced" | "flagship";
}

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

export const DEFAULT_CREDIT_PRICE_USD = 0.001; // $0.001 per credit = 1,000 credits per $1
export const DEFAULT_MODEL_IDS = [
  "gemini-3.1-flash-lite-image",
  "gemini-3.1-flash-lite",
  "gpt-4o-mini",
];

export function getModelById(modelId: string): AIModelSpec {
  const found = AI_MODELS.find((m) => m.id === modelId);
  if (found) return found;
  if (modelId.toLowerCase().includes("image")) {
    const imgModel = AI_MODELS.find((m) => m.id === "gemini-3.1-flash-lite-image");
    if (imgModel) return imgModel;
  }
  return AI_MODELS[0];
}

export interface TokenValuationInput {
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  targetMarginPercent: number;
  creditPriceUsd?: number;
}

export interface TokenValuationResult {
  modelId: string;
  modelName: string;
  provider: string;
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
  creditPriceUsd = DEFAULT_CREDIT_PRICE_USD,
}: TokenValuationInput): TokenValuationResult {
  const model = getModelById(modelId);
  const safeIn = Math.max(0, Math.floor(Number(inputTokens) || 0));
  const safeOut = Math.max(0, Math.floor(Number(outputTokens) || 0));
  const clampedMargin = Math.max(5, Math.min(95, Number(targetMarginPercent) || 75));
  const safeCreditPrice = creditPriceUsd > 0 ? creditPriceUsd : DEFAULT_CREDIT_PRICE_USD;

  const providerCostUsd =
    (safeIn / 1_000_000) * model.inputCostPer1MUsd +
    (safeOut / 1_000_000) * model.outputCostPer1MUsd;

  const rawBilledUsd = providerCostUsd / (1 - clampedMargin / 100);
  const creditsRequired = Math.max(1, Math.ceil(rawBilledUsd / safeCreditPrice));
  const billedUsd = creditsRequired * safeCreditPrice;
  const marginUsd = billedUsd - providerCostUsd;
  const marginPercent = billedUsd > 0 ? (marginUsd / billedUsd) * 100 : clampedMargin;

  return {
    modelId: model.id,
    modelName: model.name,
    provider: model.provider,
    inputTokens: safeIn,
    outputTokens: safeOut,
    providerCostUsd: Number(providerCostUsd.toFixed(6)),
    billedUsd: Number(billedUsd.toFixed(6)),
    marginUsd: Number(marginUsd.toFixed(6)),
    marginPercent: Number(marginPercent.toFixed(1)),
    creditsRequired,
  };
}

export interface ModelRateCard {
  modelId: string;
  modelName: string;
  provider: string;
  tier: AIModelSpec["tier"];
  providerInputPer1MUsd: number;
  providerOutputPer1MUsd: number;
  billedPer1MInputUsd: number;
  billedPer1MOutputUsd: number;
  creditsPer1KInput: number;
  creditsPer1KOutput: number;
  targetMarginPercent: number;
}

export function computeModelRateCard(
  modelId: string,
  targetMarginPercent: number,
  creditPriceUsd = DEFAULT_CREDIT_PRICE_USD
): ModelRateCard {
  const model = getModelById(modelId);
  const clampedMargin = Math.max(5, Math.min(95, Number(targetMarginPercent) || 75));
  const safeCreditPrice = creditPriceUsd > 0 ? creditPriceUsd : DEFAULT_CREDIT_PRICE_USD;
  const multiplier = 1 / (1 - clampedMargin / 100);

  const billedPer1MInputUsd = model.inputCostPer1MUsd * multiplier;
  const billedPer1MOutputUsd = model.outputCostPer1MUsd * multiplier;

  const creditsPer1KInput = Number(
    (billedPer1MInputUsd / 1000 / safeCreditPrice).toFixed(3)
  );
  const creditsPer1KOutput = Number(
    (billedPer1MOutputUsd / 1000 / safeCreditPrice).toFixed(3)
  );

  return {
    modelId: model.id,
    modelName: model.name,
    provider: model.provider,
    tier: model.tier,
    providerInputPer1MUsd: model.inputCostPer1MUsd,
    providerOutputPer1MUsd: model.outputCostPer1MUsd,
    billedPer1MInputUsd: Number(billedPer1MInputUsd.toFixed(4)),
    billedPer1MOutputUsd: Number(billedPer1MOutputUsd.toFixed(4)),
    creditsPer1KInput,
    creditsPer1KOutput,
    targetMarginPercent: clampedMargin,
  };
}

export function buildStandardCreditPacks(
  creditPriceUsd = DEFAULT_CREDIT_PRICE_USD,
  geoPppDiscountPercent = 40
) {
  const safeCreditPrice = creditPriceUsd > 0 ? creditPriceUsd : DEFAULT_CREDIT_PRICE_USD;
  const pppFactor = 1 - Math.max(0, Math.min(70, geoPppDiscountPercent)) / 100;

  const tiers = [
    { id: "starter", name: "Starter", priceUsd: 10 },
    { id: "growth", name: "Growth", priceUsd: 49 },
    { id: "scale", name: "Scale", priceUsd: 199 },
  ];

  return tiers.map((tier) => ({
    id: tier.id,
    name: tier.name,
    credits: Math.round(tier.priceUsd / safeCreditPrice),
    priceUsd: tier.priceUsd,
    priceEur: Number((tier.priceUsd * 0.92).toFixed(2)),
    priceGbp: Number((tier.priceUsd * 0.79).toFixed(2)),
    // INR list price in Stripe (Geo-PPP coupon applies at checkout for India)
    priceInr: Math.round(tier.priceUsd * 84),
    priceInrAfterPpp: Math.round(tier.priceUsd * 84 * pppFactor),
  }));
}
