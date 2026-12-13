import { corsJson, corsOptions } from "@/lib/cors";
import { quote } from "@/lib/pricing";
import { getProjectBySlug } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return corsOptions();
}

/** GET /api/v1/prices?projectSlug=…&country=DE&currency=eur — what a buyer there pays. */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const project = getProjectBySlug((searchParams.get("projectSlug") || "").trim());
  if (!project) return corsJson({ error: "project_not_found" }, { status: 404 });
  return corsJson(quote(project, searchParams.get("country"), searchParams.get("currency")));
}
