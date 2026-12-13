import crypto from "crypto";
import { NextResponse } from "next/server";
import { canAccessProject, forbidden, getViewer, unauthorized } from "@/lib/auth";
import { inspectStripeKey, registerWebhook, StripeKeyError } from "@/lib/connect";
import { FxUnavailableError, getUsdRates } from "@/lib/fx";
import { buildCreditPacks } from "@/lib/models";
import { projectForViewer } from "@/lib/projectView";
import { provisionStripe } from "@/lib/provision";
import { getAppUrl, stripeFromKey } from "@/lib/stripe";
import { getProjectBySlug, readStore, updateProjectBySlug } from "@/lib/store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Move a website onto the owner's own Stripe account: check the key, recreate
 * the meter, product, prices and coupon there, and register the webhook.
 * Only allowed before the website has customers (their Stripe records can't move).
 */
export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const viewer = getViewer(req);
  if (!viewer) return unauthorized();
  const { slug } = await ctx.params;
  const project = getProjectBySlug(slug);
  if (!project || !canAccessProject(viewer, project)) return forbidden();

  let key = "";
  let rotate = false;
  try {
    const b = (await req.clone().json()) as { stripeKey?: unknown; rotate?: unknown };
    key = String(b.stripeKey ?? "").trim();
    rotate = b.rotate === true;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  // Replace the key of an already-connected account (rotation): same account only.
  if (rotate) {
    const conn = project.stripeConnection;
    if (!conn) return NextResponse.json({ error: "This website isn't on your own Stripe account yet." }, { status: 400 });
    try {
      const next = await inspectStripeKey(key);
      if (next.accountId !== conn.accountId || next.livemode !== conn.livemode) {
        return NextResponse.json(
          { error: "That key belongs to a different Stripe account or mode. Use a key from the same account." },
          { status: 409 }
        );
      }
      updateProjectBySlug(project.slug, (p) => ({
        ...p,
        stripeConnection: p.stripeConnection && {
          ...p.stripeConnection,
          keyEnc: next.keyEnc,
          keyLast4: next.keyLast4,
          keyType: next.keyType,
        },
      }));
      return NextResponse.json({ ok: true, rotated: true, keyLast4: next.keyLast4 });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof StripeKeyError ? err.message : "Could not check that key." },
        { status: 400 }
      );
    }
  }

  const hasCustomers = readStore().customers.some((c) => c.projectId === project.id);
  if (hasCustomers) {
    return NextResponse.json(
      { error: "This website already has customers in the current Stripe account. Add a new website to use a different account." },
      { status: 409 }
    );
  }

  try {
    let connection = await inspectStripeKey(key);
    const fx = await getUsdRates();
    const rebuilt = buildCreditPacks(
      project.packs.map((p) => p.priceUsd),
      project.creditPriceUsd,
      fx.rates,
      project.geoPppDiscountPercent
    );
    const packs = project.packs.map((p, i) => {
      const { priceInrAfterPpp, ...n } = rebuilt[i];
      void priceInrAfterPpp;
      return { ...p, priceEur: n.priceEur, priceGbp: n.priceGbp, priceInr: n.priceInr, prices: n.prices, stripePriceId: undefined };
    });
    const provisioned = await provisionStripe(
      stripeFromKey(key),
      {
        slug: project.slug,
        name: project.name,
        description: project.description,
        websiteUrl: project.websiteUrl,
        domain: project.domain,
        creditUnitName: project.creditUnitName,
        creditPriceUsd: project.creditPriceUsd,
        geoPppDiscountPercent: project.geoPppDiscountPercent,
        packs,
        fx,
        livemode: connection.livemode,
      },
      crypto.randomBytes(3).toString("hex")
    );
    const appUrl = getAppUrl(req);
    let webhookNote: string | null = null;
    if (appUrl.startsWith("https://")) {
      try {
        connection = await registerWebhook(connection, key, `${appUrl}/api/webhooks/stripe/${project.id}`);
      } catch (err) {
        webhookNote = err instanceof Error ? err.message : "Webhook not registered.";
      }
    } else {
      webhookNote = "Webhooks need a public https URL; purchases are confirmed when buyers return from Checkout.";
    }

    const updated = updateProjectBySlug(project.slug, (p) => ({
      ...p,
      fx,
      packs: provisioned.packs,
      stripe: provisioned.resources,
      stripeConnection: connection,
      // Coupons belong to the old account; they are recreated on first use.
      regionalPricing: p.regionalPricing?.map(({ couponId, promoCodeId, couponPercent, ...r }) => {
        void couponId;
        void promoCodeId;
        void couponPercent;
        return r;
      }),
    }));
    return NextResponse.json({ project: updated && projectForViewer(updated, viewer), webhookNote });
  } catch (err) {
    if (err instanceof StripeKeyError) return NextResponse.json({ error: err.message }, { status: 400 });
    if (err instanceof FxUnavailableError) return NextResponse.json({ error: err.message }, { status: 503 });
    return NextResponse.json(
      { error: err instanceof Error ? `Stripe refused: ${err.message}` : "Could not connect that account." },
      { status: 400 }
    );
  }
}
