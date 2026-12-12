import { corsJson, corsOptions, extractApiKey } from "@/lib/cors";
import { valueTokens } from "@/lib/models";
import { getProjectByApiKey, getProjectBySlug } from "@/lib/store";

export async function OPTIONS() {
  return corsOptions();
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      projectSlug?: string;
      modelId?: string;
      inputTokens?: number;
      outputTokens?: number;
      targetMarginPercent?: number;
    };

    const apiKey = extractApiKey(req);
    const project = apiKey
      ? getProjectByApiKey(apiKey)
      : body.projectSlug
        ? getProjectBySlug(body.projectSlug)
        : null;

    const targetMarginPercent =
      typeof body.targetMarginPercent === "number"
        ? body.targetMarginPercent
        : project?.targetMarginPercent ?? 75;
    const creditPriceUsd = project?.creditPriceUsd ?? 0.001;

    const result = valueTokens({
      modelId: body.modelId || project?.selectedModelIds[0] || "gemini-3.1-flash-lite",
      inputTokens: Number(body.inputTokens) || 0,
      outputTokens: Number(body.outputTokens) || 0,
      targetMarginPercent,
      creditPriceUsd,
    });

    return corsJson({
      projectSlug: project?.slug ?? null,
      creditUnitName: project?.creditUnitName ?? "AI Credits",
      creditPriceUsd,
      ...result,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Invalid valuation request";
    return corsJson({ error: message }, { status: 400 });
  }
}
