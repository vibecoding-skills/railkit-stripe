import { corsJson, corsOptions, extractApiKey } from "@/lib/cors";
import { getAppUrl } from "@/lib/stripe";
import {
  findProjectCustomer,
  getProjectByApiKey,
  getProjectBySlug,
} from "@/lib/store";
import { activePromo, getRemainingCredits } from "@/lib/credits";
import { quote } from "@/lib/pricing";
import { pingFromBrowser, pingFromServer } from "@/lib/installPing";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return corsOptions();
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const userId = (searchParams.get("userId") || "").trim();
  const projectSlug = (searchParams.get("projectSlug") || "").trim();
  const apiKey = extractApiKey(req);

  const project = apiKey
    ? getProjectByApiKey(apiKey)
    : projectSlug
      ? getProjectBySlug(projectSlug)
      : null;

  if (project) {
    if (apiKey) pingFromServer(project);
    else pingFromBrowser(req, project);
  }

  if (!project) {
    return corsJson(
      {
        error: "project_not_found",
        message: "Provide a valid x-api-key header or projectSlug query param.",
      },
      { status: 404 }
    );
  }

  const appUrl = getAppUrl(req);
  const topupUrl = `${appUrl}/p/${encodeURIComponent(project.slug)}${
    userId ? `?user=${encodeURIComponent(userId)}` : ""
  }`;

  const customer = userId ? findProjectCustomer(project.id, userId) : null;
  const creditsGranted = customer?.creditsGranted ?? 0;
  const creditsUsed = customer?.creditsUsed ?? 0;
  const remainingCredits = customer ? getRemainingCredits(customer) : 0;

  return corsJson({
    project: {
      slug: project.slug,
      name: project.name,
      domain: project.domain,
      description: project.description,
      // Absolute so the embed widget can render it on third-party sites
      faviconUrl: project.faviconUrl.startsWith("/")
        ? `${appUrl}${project.faviconUrl}`
        : project.faviconUrl,
      creditUnitName: project.creditUnitName,
      creditPriceUsd: project.creditPriceUsd,
      geoPppDiscountPercent: project.geoPppDiscountPercent,
      packs: project.packs.map(({ stripePriceId, ...pack }) => {
        void stripePriceId;
        return pack;
      }),
    },
    pricing: quote(project, searchParams.get("country"), searchParams.get("currency")),
    freeCredits: customer ? activePromo(customer) : null,
    trialOffer: !customer && (project.trialCredits ?? 0) > 0
      ? { credits: project.trialCredits, days: project.trialExpiryDays ?? 14 }
      : null,
    autoTopUp: customer?.autoTopUp?.enabled
      ? { thresholdCredits: customer.autoTopUp.thresholdCredits, credits: customer.autoTopUp.credits }
      : null,
    userId: customer?.externalUserId ?? (userId || null),
    email: customer?.email ?? null,
    status: customer?.status ?? "unregistered",
    remainingCredits,
    creditsGranted,
    creditsUsed,
    topupUrl,
  });
}
