import { NextResponse } from "next/server";
import { decryptSecret } from "@/lib/secrets";
import { stripeFor } from "@/lib/stripe";
import { getProjectById } from "@/lib/store";
import { handleStripeWebhook } from "@/lib/webhookHandler";

/** Webhooks from a website owner's own Stripe account. */
export async function POST(req: Request, ctx: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await ctx.params;
  const project = getProjectById(projectId);
  const conn = project?.stripeConnection;
  if (!project || !conn?.webhookSecretEnc) {
    return NextResponse.json({ error: "Unknown webhook endpoint." }, { status: 404 });
  }
  return handleStripeWebhook(req, stripeFor(project), decryptSecret(conn.webhookSecretEnc), project.id);
}
