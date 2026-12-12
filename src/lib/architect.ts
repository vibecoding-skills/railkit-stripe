import type { PricingBlueprint } from "./types";

export interface ArchitectPreset {
  id: string;
  productName: string;
  description: string;
  modelStack: string;
  avgCostPerCallUsd: number;
}

export const ARCHITECT_PRESETS: ArchitectPreset[] = [
  {
    id: "voxdub",
    productName: "VoxDub AI",
    description:
      "Real-time AI video dubbing and lip-sync localization API for global creators and media studios across 32 languages.",
    modelStack: "Gemini 2.5 Flash + ElevenLabs Neural Voice + Whisper v3",
    avgCostPerCallUsd: 0.045,
  },
  {
    id: "codeaudit",
    productName: "CodeAudit AI",
    description:
      "Autonomous pull-request security reviewer and exploit verifier that runs deep AST reasoning and patch synthesis on every commit.",
    modelStack: "Claude 3.7 Sonnet + Gemini 2.5 Pro Reasoning",
    avgCostPerCallUsd: 0.068,
  },
  {
    id: "lexparse",
    productName: "LexParse AI",
    description:
      "Global contract intelligence API that extracts indemnity clauses, cross-border compliance risks, and redline diffs in seconds.",
    modelStack: "Gemini 2.5 Pro + Custom Legal Embeddings",
    avgCostPerCallUsd: 0.052,
  },
];

function slugifyKey(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
}

export function buildDeterministicBlueprint(input: {
  productName: string;
  description: string;
  modelStack: string;
  avgCostPerCallUsd: number;
}): PricingBlueprint {
  const name = input.productName.trim() || "VoxDub AI";
  const desc =
    input.description.trim() ||
    "AI-native SaaS platform with real-time metered inference and global multi-currency billing.";
  const stack = input.modelStack.trim() || "Gemini 2.5 Flash + Reasoning Agents";
  const cost = Math.max(0.005, Number(input.avgCostPerCallUsd) || 0.045);

  // Target ~75-82% gross margin on standard 25-credit calls
  const targetMargin = cost > 0.06 ? 76 : 82;
  const starterPackUsd = cost > 0.06 ? 29 : 19;
  const starterPackEur = Math.round(starterPackUsd * 0.92);
  const starterPackInr = Math.round(starterPackUsd * 84);
  const baseMonthlyUsd = cost > 0.06 ? 49 : 29;
  const baseMonthlyEur = Math.round(baseMonthlyUsd * 0.92);
  const baseMonthlyGbp = Math.round(baseMonthlyUsd * 0.79);
  const baseMonthlyInr = Math.round(baseMonthlyUsd * 84);

  const lower = `${name} ${desc}`.toLowerCase();
  let unitLabel = "AI Credits";
  let tagline = "Global AI Workflow API & Real-Time Inference Engine";

  if (lower.includes("video") || lower.includes("dub") || lower.includes("voice")) {
    unitLabel = "Dubbing Credits";
    tagline = "Studio-Grade AI Video Dubbing & Lip-Sync Localization";
  } else if (lower.includes("code") || lower.includes("pr") || lower.includes("security")) {
    unitLabel = "Audit Credits";
    tagline = "Autonomous PR Security & Exploit Verification Agent";
  } else if (lower.includes("legal") || lower.includes("contract") || lower.includes("lex")) {
    unitLabel = "Contract Credits";
    tagline = "Cross-Border Contract Intelligence & Redline API";
  }

  return {
    productName: name,
    tagline,
    description: desc,
    modelStack: stack,
    avgCostPerCallUsd: Number(cost.toFixed(4)),
    unitLabel,
    baseMonthlyUsd,
    baseMonthlyEur,
    baseMonthlyGbp,
    baseMonthlyInr,
    includedCredits: 500,
    starterPackUsd,
    starterPackEur,
    starterPackInr,
    topupPackUsd: 10,
    topupCredits: 1000,
    meteredRateCentsPerCredit: "1",
    geoPppDiscountPercent: 40,
    targetGrossMarginPercent: targetMargin,
    entitlements: [
      {
        key: `${slugifyKey(name)}_api_access`,
        name: `${name} Production API Access`,
        description: "Unlocks authenticated SDK & REST inference endpoints with license key verification.",
      },
      {
        key: `${slugifyKey(name)}_priority_models`,
        name: "Priority Reasoning & Low-Latency Routing",
        description: "Grants access to high-context reasoning models and priority GPU queues.",
      },
    ],
    alertThresholdCredits: 500,
    rationale: `Designed for ${stack} at ~$${cost.toFixed(3)}/call Shadow COGS: prepaid $5.00 (500 ${unitLabel}) Credit Grant protects against runaway agent loops via RailKit's <5ms HTTP 402 circuit breaker, while sub-cent Stripe Billing Meter overages ($0.01/credit) sustain a ${targetMargin}% gross margin across USD, EUR, GBP, and 40% Geo-PPP INR buyers.`,
    generatedBy: "deterministic",
  };
}

export async function generatePricingBlueprint(input: {
  productName: string;
  description: string;
  modelStack: string;
  avgCostPerCallUsd: number;
}): Promise<PricingBlueprint> {
  const fallback = buildDeterministicBlueprint(input);

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();

  const prompt = `You are RailKit's AI Pricing Architect for global AI SaaS founders building on Stripe Billing.
Given this product:
- Product Name: ${input.productName}
- Description: ${input.description}
- Model Stack: ${input.modelStack}
- Estimated LLM COGS per standard call (USD): ${input.avgCostPerCallUsd}

Return ONLY valid JSON (no markdown fences) with these exact fields:
{
  "tagline": "short punchy 6-9 word product tagline",
  "unitLabel": "short credit unit name e.g. Dubbing Credits",
  "baseMonthlyUsd": 29,
  "starterPackUsd": 19,
  "targetGrossMarginPercent": 80,
  "rationale": "2 crisp sentences explaining why hybrid prepaid credits + metered overage + 40% India Geo-PPP protects gross margin against runaway AI loops."
}`;

  if (geminiKey) {
    const candidateModels = [
      process.env.GEMINI_MODEL?.trim(),
      "gemini-3.1-flash-lite",
      "gemini-3.8-flash",
      "gemini-2.5-flash",
    ].filter((m): m is string => Boolean(m));

    for (const model of candidateModels) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            model
          )}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                temperature: 0.3,
                responseMimeType: "application/json",
              },
            }),
          }
        );
        if (res.ok) {
          const data = (await res.json()) as {
            candidates?: Array<{
              content?: { parts?: Array<{ text?: string }> };
            }>;
          };
          const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            const parsed = JSON.parse(text) as Partial<PricingBlueprint>;
            const baseUsd = Math.max(9, Math.min(299, Number(parsed.baseMonthlyUsd) || fallback.baseMonthlyUsd));
            const starterUsd = Math.max(9, Math.min(99, Number(parsed.starterPackUsd) || fallback.starterPackUsd));
            return {
              ...fallback,
              tagline: parsed.tagline || fallback.tagline,
              unitLabel: parsed.unitLabel || fallback.unitLabel,
              baseMonthlyUsd: baseUsd,
              baseMonthlyEur: Math.round(baseUsd * 0.92),
              baseMonthlyGbp: Math.round(baseUsd * 0.79),
              baseMonthlyInr: Math.round(baseUsd * 84),
              starterPackUsd: starterUsd,
              starterPackEur: Math.round(starterUsd * 0.92),
              starterPackInr: Math.round(starterUsd * 84),
              targetGrossMarginPercent:
                Number(parsed.targetGrossMarginPercent) || fallback.targetGrossMarginPercent,
              rationale: parsed.rationale || fallback.rationale,
              generatedBy: "gemini",
            };
          }
        }
      } catch {
        // Try next model in cascade
      }
    }
  }

  if (openaiKey) {
    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          response_format: { type: "json_object" },
          messages: [{ role: "user", content: prompt }],
          temperature: 0.3,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = data.choices?.[0]?.message?.content;
        if (text) {
          const parsed = JSON.parse(text) as Partial<PricingBlueprint>;
          const baseUsd = Math.max(9, Math.min(299, Number(parsed.baseMonthlyUsd) || fallback.baseMonthlyUsd));
          const starterUsd = Math.max(9, Math.min(99, Number(parsed.starterPackUsd) || fallback.starterPackUsd));
          return {
            ...fallback,
            tagline: parsed.tagline || fallback.tagline,
            unitLabel: parsed.unitLabel || fallback.unitLabel,
            baseMonthlyUsd: baseUsd,
            baseMonthlyEur: Math.round(baseUsd * 0.92),
            baseMonthlyGbp: Math.round(baseUsd * 0.79),
            baseMonthlyInr: Math.round(baseUsd * 84),
            starterPackUsd: starterUsd,
            starterPackEur: Math.round(starterUsd * 0.92),
            starterPackInr: Math.round(starterUsd * 84),
            targetGrossMarginPercent:
              Number(parsed.targetGrossMarginPercent) || fallback.targetGrossMarginPercent,
            rationale: parsed.rationale || fallback.rationale,
            generatedBy: "openai",
          };
        }
      }
    } catch {
      // Fall through cleanly
    }
  }

  return fallback;
}
