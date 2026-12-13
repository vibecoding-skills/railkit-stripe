import crypto from "crypto";
import { NextResponse } from "next/server";
import { AI_MODELS, buildCreditPacks, CUSTOM_MODEL_ID, listPrice } from "@/lib/models";
import { FxUnavailableError, getUsdRates } from "@/lib/fx";
import { fetchWebsiteMetadata, recommendNaming } from "@/lib/onboard";
import { getAppUrl, getStripe, isStripeConfigured, projectLivemode, stripeFromKey } from "@/lib/stripe";
import { provisionStripe } from "@/lib/provision";
import { inspectStripeKey, registerWebhook, StripeKeyError } from "@/lib/connect";
import { ensureUniqueSlug, listProjectsForOwner, saveProject } from "@/lib/store";
import { getViewer, unauthorized } from "@/lib/auth";
import { projectForViewer } from "@/lib/projectView";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_WEBSITES_PER_ACCOUNT = 20;
import type { CreditPack, ModelPrice, Project, StripeConnection } from "@/lib/types";
import { BlockedUrlError } from "@/lib/safeFetch";

export async function POST(req: Request) {
  const viewer = getViewer(req);
  if (!viewer) return unauthorized();
  const ownerId = viewer.user.id;
  if (
    viewer.kind === "user" &&
    listProjectsForOwner(ownerId).length >= MAX_WEBSITES_PER_ACCOUNT
  ) {
    return NextResponse.json(
      { error: `You can connect up to ${MAX_WEBSITES_PER_ACCOUNT} websites per account.` },
      { status: 400 }
    );
  }

  try {
    const body = (await req.json()) as {
      websiteUrl?: string;
      name?: string;
      description?: string;
      targetMarginPercent?: number;
      selectedModelIds?: string[];
      creditUnitName?: string;
      geoPppDiscountPercent?: number;
      creditPriceUsd?: number;
      packPricesUsd?: number[];
      modelPrices?: Record<string, ModelPrice>;
      stripeKey?: string;
    };

    if (!body.websiteUrl || !body.websiteUrl.trim()) {
      return NextResponse.json(
        { error: "Please enter a valid website URL (e.g. https://example.com)." },
        { status: 400 }
      );
    }

    // 1. Scrape website metadata (4s timeout with clean fallback)
    let siteMeta;
    try {
      siteMeta = await fetchWebsiteMetadata(body.websiteUrl);
    } catch (err) {
      return NextResponse.json(
        {
          error:
            err instanceof BlockedUrlError
              ? err.message
              : "Invalid website URL format. Include a domain like example.com.",
        },
        { status: 400 }
      );
    }

    const projectName = body.name?.trim() || siteMeta.name;
    const projectDescription = body.description?.trim() || siteMeta.description;
    const targetMarginPercent = Math.max(
      10,
      Math.min(92, Math.round(Number(body.targetMarginPercent) || 75))
    );
    const geoPppDiscountPercent = Math.max(
      0,
      Math.min(70, Math.round(Number(body.geoPppDiscountPercent ?? 40)))
    );

    const validModelSet = new Set(AI_MODELS.map((m) => m.id));
    // Built-in models, or any custom model id the owner priced themselves.
    const finalModelIds = Array.isArray(body.selectedModelIds)
      ? [...new Set(body.selectedModelIds)]
          .filter((id) => validModelSet.has(id) || (CUSTOM_MODEL_ID.test(id) && !!body.modelPrices?.[id]))
          .slice(0, 40)
      : [];
    if (finalModelIds.length === 0) {
      return NextResponse.json({ error: "Choose at least one AI model." }, { status: 400 });
    }

    // Owner-set token costs (pre-filled from provider list prices in the form)
    const modelPrices: Record<string, ModelPrice> = {};
    for (const id of finalModelIds) {
      const given = body.modelPrices?.[id];
      const fallback = listPrice(id);
      const inP = Number(given?.inputPer1MUsd ?? fallback?.inputPer1MUsd);
      const outP = Number(given?.outputPer1MUsd ?? fallback?.outputPer1MUsd);
      if (!(inP >= 0 && outP >= 0 && inP < 10000 && outP < 10000)) {
        return NextResponse.json({ error: `Enter valid token prices for ${id}.` }, { status: 400 });
      }
      modelPrices[id] = { inputPer1MUsd: inP, outputPer1MUsd: outP };
    }

    const creditPriceUsd = Number(body.creditPriceUsd);
    if (!(creditPriceUsd > 0 && creditPriceUsd <= 1)) {
      return NextResponse.json(
        { error: "Credit value must be greater than $0 and at most $1 per credit." },
        { status: 400 }
      );
    }
    const packPricesUsd = Array.isArray(body.packPricesUsd) ? body.packPricesUsd.map(Number) : [];
    if (
      packPricesUsd.length !== 3 ||
      packPricesUsd.some((p) => !(p >= 1 && p <= 10000)) ||
      !(packPricesUsd[0] < packPricesUsd[1] && packPricesUsd[1] < packPricesUsd[2])
    ) {
      return NextResponse.json(
        { error: "Enter three increasing pack prices between $1 and $10,000." },
        { status: 400 }
      );
    }

    // Live exchange rates for EUR / GBP / INR prices
    let fx;
    try {
      fx = await getUsdRates();
    } catch (err) {
      const message = err instanceof FxUnavailableError ? err.message : "Exchange rates unavailable.";
      return NextResponse.json({ error: message }, { status: 503 });
    }

    const naming = await recommendNaming(
      { ...siteMeta, name: projectName, description: projectDescription },
      finalModelIds
    );
    const creditUnitName =
      body.creditUnitName?.trim().slice(0, 32) || naming.creditUnitName || "Credits";
    const packs: CreditPack[] = buildCreditPacks(
      packPricesUsd,
      creditPriceUsd,
      fx.rates,
      geoPppDiscountPercent
    ).map(({ priceInrAfterPpp, ...p }, i) => {
      void priceInrAfterPpp;
      return { ...p, name: naming.packNames?.[i] ?? p.name };
    });

    const slug = ensureUniqueSlug(siteMeta.slug);
    const shortId = crypto.randomBytes(3).toString("hex");
    const projectId = `proj_${shortId}`;

    // Owner's own Stripe account (optional); otherwise Tokentill's.
    const rawKey = typeof body.stripeKey === "string" ? body.stripeKey.trim() : "";
    let connection: StripeConnection | undefined;
    if (rawKey) {
      try {
        connection = await inspectStripeKey(rawKey);
      } catch (err) {
        return NextResponse.json(
          { error: err instanceof StripeKeyError ? err.message : "Could not check that Stripe key." },
          { status: 400 }
        );
      }
    } else if (!isStripeConfigured()) {
      return NextResponse.json({ error: "Add your Stripe secret key to continue." }, { status: 400 });
    }
    const stripe = connection ? stripeFromKey(rawKey) : getStripe();
    const livemode = connection ? connection.livemode : projectLivemode(null);

    const provisioned = await provisionStripe(
      stripe,
      {
        slug,
        name: projectName,
        description: projectDescription,
        websiteUrl: siteMeta.websiteUrl,
        domain: siteMeta.domain,
        creditUnitName,
        creditPriceUsd,
        geoPppDiscountPercent,
        packs,
        fx,
        livemode,
      },
      shortId
    );

    if (connection) {
      const appUrl = getAppUrl(req);
      if (appUrl.startsWith("https://")) {
        try {
          connection = await registerWebhook(connection, rawKey, `${appUrl}/api/webhooks/stripe/${projectId}`);
        } catch {
          // Without a webhook, credits are still granted when the buyer returns from Checkout.
        }
      }
    }

    const project: Project = {
      id: projectId,
      ownerId,
      installation: {},
      slug,
      name: projectName,
      websiteUrl: siteMeta.websiteUrl,
      domain: siteMeta.domain,
      description: projectDescription,
      faviconUrl: siteMeta.faviconUrl,
      apiKey: `rk_proj_${crypto.randomBytes(18).toString("hex")}`,
      createdAt: new Date().toISOString(),
      creditUnitName,
      creditPriceUsd,
      targetMarginPercent,
      selectedModelIds: finalModelIds,
      modelPrices,
      fx,
      geoPppDiscountPercent,
      packs: provisioned.packs,
      stripe: provisioned.resources,
      ...(connection ? { stripeConnection: connection } : {}),
    };

    saveProject(project);

    return NextResponse.json({
      project: projectForViewer(project, viewer),
      scrapedLive: siteMeta.scrapedLive,
      namingSource: naming.generatedBy,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to onboard website";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
