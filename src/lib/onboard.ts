import {
  buildStandardCreditPacks,
  DEFAULT_CREDIT_PRICE_USD,
  getModelById,
} from "./models";
import type { CreditPack } from "./types";

export interface WebsiteMetadata {
  websiteUrl: string;
  domain: string;
  slug: string;
  name: string;
  description: string;
  faviconUrl: string;
  scrapedLive: boolean;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function titleCaseFromDomain(domain: string): string {
  const root = domain.replace(/^www\./i, "").split(".")[0] || "App";
  return root
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function normalizeWebsiteUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  return new URL(withProtocol);
}

export async function fetchWebsiteMetadata(
  rawUrl: string
): Promise<WebsiteMetadata> {
  const parsed = normalizeWebsiteUrl(rawUrl);
  const websiteUrl = `${parsed.protocol}//${parsed.host}${
    parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/+$/, "")
  }`;
  const domain = parsed.hostname.replace(/^www\./i, "").toLowerCase();
  const slug = domain
    .split(".")[0]
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 28) || "app";
  const fallbackName = titleCaseFromDomain(domain);
  const faviconUrl = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(
    domain
  )}&sz=64`;

  let name = fallbackName;
  let description = `AI token credits and metered usage billing for ${domain}.`;
  let scrapedLive = false;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);

  try {
    const res = await fetch(websiteUrl, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; RailKitBot/1.0; +https://railkit.dev)",
        Accept: "text/html,application/xhtml+xml",
      },
    });

    if (res.ok) {
      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("text/html") || contentType.includes("xhtml")) {
        const html = (await res.text()).slice(0, 60_000);

        const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        const ogTitleMatch =
          html.match(
            /<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i
          ) ||
          html.match(
            /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:site_name["']/i
          );
        const metaDescMatch =
          html.match(
            /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i
          ) ||
          html.match(
            /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i
          ) ||
          html.match(
            /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i
          );

        const rawTitle = ogTitleMatch?.[1] || titleMatch?.[1] || "";
        if (rawTitle) {
          const cleaned = decodeHtmlEntities(rawTitle)
            .split(/\s*[|–—•·]\s*/)[0]
            .trim();
          if (cleaned.length >= 2 && cleaned.length <= 48) {
            name = cleaned;
          }
        }

        if (metaDescMatch?.[1]) {
          const cleanedDesc = decodeHtmlEntities(metaDescMatch[1]).slice(0, 180);
          if (cleanedDesc.length >= 8) {
            description = cleanedDesc;
          }
        }
        scrapedLive = true;
      }
    }
  } catch {
    // Graceful fallback if target site blocks bots or times out
  } finally {
    clearTimeout(timeout);
  }

  return {
    websiteUrl,
    domain,
    slug,
    name,
    description,
    faviconUrl,
    scrapedLive,
  };
}

export interface RecommendedPricing {
  creditUnitName: string;
  creditPriceUsd: number;
  packs: CreditPack[];
  generatedBy: "gemini" | "deterministic";
}

export async function recommendTokenPricing(
  siteMeta: WebsiteMetadata,
  selectedModelIds: string[],
  targetMarginPercent: number,
  geoPppDiscountPercent = 40
): Promise<RecommendedPricing> {
  const standardPacks = buildStandardCreditPacks(
    DEFAULT_CREDIT_PRICE_USD,
    geoPppDiscountPercent
  ).map((p) => ({
    id: p.id,
    name: p.name,
    credits: p.credits,
    priceUsd: p.priceUsd,
    priceEur: p.priceEur,
    priceGbp: p.priceGbp,
    priceInr: p.priceInr,
  }));

  const fallback: RecommendedPricing = {
    creditUnitName: "AI Credits",
    creditPriceUsd: DEFAULT_CREDIT_PRICE_USD,
    packs: standardPacks,
    generatedBy: "deterministic",
  };

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return fallback;

  const modelSummary = selectedModelIds
    .map((id) => {
      const m = getModelById(id);
      return `${m.name} ($${m.inputCostPer1MUsd}/1M in, $${m.outputCostPer1MUsd}/1M out)`;
    })
    .join(", ");

  const prompt = [
    `You are a SaaS AI pricing architect. Return ONLY valid JSON with no markdown fences.`,
    `Website: ${siteMeta.name} (${siteMeta.domain})`,
    `Description: ${siteMeta.description}`,
    `AI Models: ${modelSummary}`,
    `Target Gross Margin: ${targetMarginPercent}%`,
    `Return JSON: { "creditUnitName": "<2-3 word credit unit name, e.g. AI Credits, Compute Credits, Token Credits>", "packNames": ["Starter", "Growth", "Scale"] }`,
  ].join("\n");

  const candidates = ["gemini-3.1-flash-lite", "gemini-3.8-flash"];
  for (const modelName of candidates) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.2,
              responseMimeType: "application/json",
            },
          }),
        }
      );

      if (!res.ok) continue;
      const payload = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) continue;

      const parsed = JSON.parse(text) as {
        creditUnitName?: string;
        packNames?: string[];
      };

      const unitName =
        typeof parsed.creditUnitName === "string" &&
        parsed.creditUnitName.trim().length >= 3
          ? parsed.creditUnitName.trim().slice(0, 32)
          : fallback.creditUnitName;

      const packs = standardPacks.map((pack, idx) => ({
        ...pack,
        name:
          Array.isArray(parsed.packNames) &&
          typeof parsed.packNames[idx] === "string" &&
          parsed.packNames[idx].trim().length >= 2
            ? parsed.packNames[idx].trim().slice(0, 24)
            : pack.name,
      }));

      return {
        creditUnitName: unitName,
        creditPriceUsd: DEFAULT_CREDIT_PRICE_USD,
        packs,
        generatedBy: "gemini",
      };
    } catch {
      // Try next candidate or deterministic fallback
    } finally {
      clearTimeout(timeout);
    }
  }

  return fallback;
}
