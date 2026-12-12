import { NextResponse } from "next/server";
import {
  isAdminProtected,
  isAdminRequest,
  maskApiKey,
  requireAdmin,
} from "@/lib/adminAuth";
import { AI_MODELS } from "@/lib/models";
import {
  deleteProjectBySlug,
  getProjectBySlug,
  updateProjectBySlug,
} from "@/lib/store";
import type { CreditPack } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const project = getProjectBySlug(slug);
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }
  const isAdmin = isAdminRequest(req);
  return NextResponse.json({
    project: {
      ...project,
      apiKey: isAdmin ? project.apiKey : "",
      apiKeyMasked: maskApiKey(project.apiKey),
    },
    isAdmin,
    adminProtected: isAdminProtected(),
  });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const denied = requireAdmin(req);
  if (denied) return denied;

  const { slug } = await context.params;
  try {
    const body = (await req.json()) as {
      targetMarginPercent?: number;
      selectedModelIds?: string[];
      creditUnitName?: string;
      packs?: CreditPack[];
    };

    const validModels = new Set(AI_MODELS.map((m) => m.id));

    const updated = updateProjectBySlug(slug, (project) => {
      const next = { ...project };

      if (typeof body.targetMarginPercent === "number") {
        next.targetMarginPercent = Math.max(
          10,
          Math.min(92, Math.round(body.targetMarginPercent))
        );
      }

      if (Array.isArray(body.selectedModelIds)) {
        const filtered = body.selectedModelIds.filter((id) =>
          validModels.has(id)
        );
        if (filtered.length > 0) {
          next.selectedModelIds = filtered;
        }
      }

      if (typeof body.creditUnitName === "string" && body.creditUnitName.trim()) {
        next.creditUnitName = body.creditUnitName.trim().slice(0, 32);
      }

      if (Array.isArray(body.packs) && body.packs.length > 0) {
        next.packs = body.packs.map((pack, idx) => ({
          ...(project.packs[idx] ?? {}),
          ...pack,
        }));
      }

      return next;
    });

    if (!updated) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    return NextResponse.json({
      project: {
        ...updated,
        apiKeyMasked: maskApiKey(updated.apiKey),
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update project";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const denied = requireAdmin(req);
  if (denied) return denied;

  const { slug } = await context.params;
  const deleted = deleteProjectBySlug(slug);
  if (!deleted) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }
  return NextResponse.json({ deleted: true, slug });
}
