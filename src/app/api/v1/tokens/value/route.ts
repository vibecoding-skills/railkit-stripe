import { corsJson, corsOptions, extractApiKey } from "@/lib/cors";
import { projectModelPrice, UnknownModelError, valueTokens } from "@/lib/models";
import { getProjectByApiKey } from "@/lib/store";

export async function OPTIONS() {
  return corsOptions();
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      modelId?: string;
      inputTokens?: number;
      outputTokens?: number;
      targetMarginPercent?: number;
    };

    // Server-only: the result reveals the website's own model costs and margin.
    const apiKey = extractApiKey(req);
    const project = apiKey ? getProjectByApiKey(apiKey) : null;

    if (!project) {
      return corsJson(
        { error: "unauthorized", message: "Provide your website's secret key in the x-api-key header." },
        { status: 401 }
      );
    }
    const modelId = body.modelId?.trim() || "";
    const price = modelId ? projectModelPrice(project, modelId) : null;
    if (!price) {
      return corsJson(
        { error: "model_not_priced", message: new UnknownModelError(modelId || "(none)").message },
        { status: 400 }
      );
    }
    const targetMarginPercent =
      typeof body.targetMarginPercent === "number"
        ? body.targetMarginPercent
        : project.targetMarginPercent;
    const creditPriceUsd = project.creditPriceUsd;

    const result = valueTokens({
      modelId,
      inputTokens: Number(body.inputTokens) || 0,
      outputTokens: Number(body.outputTokens) || 0,
      targetMarginPercent,
      creditPriceUsd,
      price,
    });

    return corsJson({
      projectSlug: project.slug,
      creditUnitName: project.creditUnitName,
      creditPriceUsd,
      ...result,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Invalid valuation request";
    return corsJson({ error: message }, { status: 400 });
  }
}
