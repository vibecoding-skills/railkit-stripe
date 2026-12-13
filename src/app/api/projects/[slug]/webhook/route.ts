import crypto from "crypto";
import { NextResponse } from "next/server";
import { canAccessProject, forbidden, getViewer, unauthorized } from "@/lib/auth";
import { notifyOwner } from "@/lib/ownerWebhooks";
import { assertPublicUrl, BlockedUrlError } from "@/lib/safeFetch";
import { encryptSecret } from "@/lib/secrets";
import { getProjectBySlug, updateProjectBySlug } from "@/lib/store";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ slug: string }> };

async function load(req: Request, ctx: Ctx) {
  const viewer = getViewer(req);
  if (!viewer) return { error: unauthorized() } as const;
  const { slug } = await ctx.params;
  const project = getProjectBySlug(slug);
  if (!project || !canAccessProject(viewer, project)) return { error: forbidden() } as const;
  return { viewer, project } as const;
}

/** Set the webhook URL. Returns a new signing secret (shown once). Body: { url, test?: true } */
export async function POST(req: Request, ctx: Ctx) {
  const auth = await load(req, ctx);
  if ("error" in auth) return auth.error;
  let body: { url?: unknown; test?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  if (body.test === true) {
    if (!auth.project.ownerWebhook) return NextResponse.json({ error: "Add a webhook URL first." }, { status: 400 });
    const r = await notifyOwner(auth.project, "test", { message: "Test event from Tokentill" });
    return NextResponse.json({ result: r });
  }

  const url = typeof body.url === "string" ? body.url.trim() : "";
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") throw new BlockedUrlError("Webhook URL must use https.");
    await assertPublicUrl(url);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof BlockedUrlError ? err.message : "Enter a valid https URL." },
      { status: 400 }
    );
  }
  const secret = `whsec_rk_${crypto.randomBytes(24).toString("hex")}`;
  updateProjectBySlug(auth.project.slug, (p) => ({
    ...p,
    ownerWebhook: { url, secretEnc: encryptSecret(secret), createdAt: new Date().toISOString(), deliveries: [] },
  }));
  return NextResponse.json({ url, secret });
}

export async function DELETE(req: Request, ctx: Ctx) {
  const auth = await load(req, ctx);
  if ("error" in auth) return auth.error;
  updateProjectBySlug(auth.project.slug, (p) => ({ ...p, ownerWebhook: undefined }));
  return NextResponse.json({ ok: true });
}
