import type { ModelPrice } from "@/lib/types";

/**
 * Current provider list prices from OpenRouter's public model catalog
 * (https://openrouter.ai/api/v1/models), which tracks OpenAI, Google and
 * Anthropic pricing. Cached for an hour.
 */
const CATALOG_URL = "https://openrouter.ai/api/v1/models";
const CACHE_MS = 60 * 60 * 1000;

/** Our model id → catalog id, and which price field is the output price. */
const MAP: Record<string, { id: string; output?: string }> = {
  "gemini-3.1-flash-lite": { id: "google/gemini-3.1-flash-lite" },
  "gemini-3.1-flash-lite-image": { id: "google/gemini-3.1-flash-lite-image", output: "image_output" },
  "gemini-3.8-flash": { id: "google/gemini-3.8-flash" },
  "gpt-4o-mini": { id: "openai/gpt-4o-mini" },
  "gpt-4o": { id: "openai/gpt-4o" },
  "claude-3.7-sonnet": { id: "anthropic/claude-3.7-sonnet" },
};

let memo: { at: number; prices: Record<string, Record<string, string>> } | null = null;

async function catalog(): Promise<Record<string, Record<string, string>>> {
  if (memo && Date.now() - memo.at < CACHE_MS) return memo.prices;
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(CATALOG_URL, { signal: controller.signal });
    if (!res.ok) throw new Error(`Model catalog HTTP ${res.status}`);
    const data = (await res.json()) as { data?: Array<{ id: string; pricing?: Record<string, string> }> };
    const prices: Record<string, Record<string, string>> = {};
    for (const m of data.data ?? []) if (m.pricing) prices[m.id] = m.pricing;
    memo = { at: Date.now(), prices };
    return prices;
  } finally {
    clearTimeout(t);
  }
}

export interface LivePriceResult {
  modelId: string;
  price: ModelPrice | null;
  source: string;
}

/** Live USD prices per 1M tokens for the given models (null when the catalog doesn't list one). */
export async function liveModelPrices(modelIds: string[]): Promise<LivePriceResult[]> {
  const cat = await catalog();
  return modelIds.map((modelId) => {
    const m = MAP[modelId];
    const p = m ? cat[m.id] : undefined;
    const inP = Number(p?.prompt);
    const outP = Number(p?.[m?.output ?? "completion"]);
    if (!m || !p || Number.isNaN(inP) || Number.isNaN(outP) || inP < 0 || outP < 0) {
      return { modelId, price: null, source: m?.id ?? modelId };
    }
    const per1M = (v: number) => Number((v * 1_000_000).toFixed(6));
    return { modelId, price: { inputPer1MUsd: per1M(inP), outputPer1MUsd: per1M(outP) }, source: m.id };
  });
}
