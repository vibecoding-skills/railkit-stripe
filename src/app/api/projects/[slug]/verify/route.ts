import { NextResponse } from "next/server";
import { canAccessProject, forbidden, getViewer, unauthorized } from "@/lib/auth";
import { projectForViewer } from "@/lib/projectView";
import { getProjectBySlug, updateInstallation } from "@/lib/store";
import { safeFetch } from "@/lib/safeFetch";

export const dynamic = "force-dynamic";

/**
 * "Check installation": fetch the customer's homepage and look for the Tokentill
 * embed snippet for this website.
 */
export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const viewer = getViewer(req);
  if (!viewer) return unauthorized();
  const { slug } = await ctx.params;
  const project = getProjectBySlug(slug);
  if (!project || !canAccessProject(viewer, project)) return forbidden();

  let result: "found" | "not_found" | "unreachable" = "unreachable";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await safeFetch(project.websiteUrl, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; TokentillInstallCheck/1.0)",
        Accept: "text/html,application/xhtml+xml",
      },
    });
    if (res.ok) {
      const html = (await res.text()).slice(0, 500_000);
      const escaped = project.slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const hasScript = /\/api\/embed\.js/i.test(html);
      const hasProject = new RegExp(`data-project=["']${escaped}["']`, "i").test(html);
      result = hasScript && hasProject ? "found" : "not_found";
    }
  } catch {
    result = "unreachable";
  } finally {
    clearTimeout(timeout);
  }

  const now = new Date().toISOString();
  const updated = updateInstallation(project.id, {
    lastCheckAt: now,
    lastCheckResult: result,
    ...(result === "found" ? { verifiedAt: now } : {}),
  });

  return NextResponse.json({
    result,
    project: updated ? projectForViewer(updated, viewer) : null,
  });
}
