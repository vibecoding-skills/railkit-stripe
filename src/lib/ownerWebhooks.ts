import crypto from "crypto";
import { decryptSecret } from "@/lib/secrets";
import { BlockedUrlError, safeFetch } from "@/lib/safeFetch";
import { getProjectById, updateProjectBySlug } from "@/lib/store";
import type { Project } from "@/lib/types";

export const OWNER_EVENTS = [
  "credits.purchased",
  "balance.low",
  "topup.succeeded",
  "topup.failed",
  "buyer.flagged",
  "trial.started",
] as const;
export type OwnerEvent = (typeof OWNER_EVENTS)[number] | "test";

/** Stripe-style signature: t=<unix>,v1=HMAC_SHA256(secret, "<t>.<body>"). */
export function signPayload(secret: string, body: string, t = Math.floor(Date.now() / 1000)): string {
  const v1 = crypto.createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  return `t=${t},v1=${v1}`;
}

/**
 * Send an event to the website owner's webhook, if they set one. Waits at most
 * a few seconds and never throws: a slow or failing endpoint must not break billing.
 */
export async function notifyOwner(
  projectOrId: Project | string,
  type: OwnerEvent,
  data: Record<string, unknown>
): Promise<{ delivered: boolean; status?: number; error?: string } | null> {
  const project = typeof projectOrId === "string" ? getProjectById(projectOrId) : getProjectById(projectOrId.id) ?? projectOrId;
  const hook = project?.ownerWebhook;
  if (!project || !hook?.url || !hook.secretEnc) return null;

  const event = {
    id: `evt_rk_${crypto.randomBytes(10).toString("hex")}`,
    type,
    created: Math.floor(Date.now() / 1000),
    website: project.slug,
    data,
  };
  const body = JSON.stringify(event);
  let result: { delivered: boolean; status?: number; error?: string };
  try {
    const signature = signPayload(decryptSecret(hook.secretEnc), body);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const res = await safeFetch(hook.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "RailKit-Signature": signature, "User-Agent": "RailKit-Webhooks/1.0" },
        body,
        signal: controller.signal,
      });
      result = { delivered: res.ok, status: res.status };
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    result = {
      delivered: false,
      error: err instanceof BlockedUrlError ? err.message : err instanceof Error && err.name === "AbortError" ? "Timed out after 3s" : "Could not connect",
    };
  }

  updateProjectBySlug(project.slug, (p) => ({
    ...p,
    ownerWebhook: p.ownerWebhook && {
      ...p.ownerWebhook,
      deliveries: [
        { id: event.id, type, at: new Date().toISOString(), ok: result.delivered, status: result.status, error: result.error },
        ...(p.ownerWebhook.deliveries ?? []),
      ].slice(0, 20),
    },
  }));
  return result;
}
