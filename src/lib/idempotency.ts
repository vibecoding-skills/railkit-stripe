import crypto from "crypto";
import { readStore, writeStore } from "@/lib/store";

const TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 20000;

/** The caller's Idempotency-Key header (or body.idempotencyKey), if valid. */
export function idempotencyKey(req: Request, body?: { idempotencyKey?: unknown }): string | null {
  const raw = req.headers.get("idempotency-key") ?? (typeof body?.idempotencyKey === "string" ? body.idempotencyKey : "");
  const k = (raw || "").trim();
  return k && k.length <= 255 ? k : null;
}

/** Stripe meter event identifier for a key: stable, ≤100 chars, unique per website. */
export function meterIdentifier(projectId: string, key: string | null): string {
  if (!key) return crypto.randomUUID();
  return `rk_${crypto.createHash("sha256").update(`${projectId}:${key}`).digest("hex").slice(0, 40)}`;
}

export type Claim =
  | { state: "new" }
  | { state: "replay"; status: number; body: unknown }
  | { state: "in_progress" };

/** Claim a key before doing the work. Synchronous, so two requests can't both win. */
export function claimKey(projectId: string, key: string): Claim {
  const store = readStore();
  const map = (store.idempotency ??= {});
  const id = `${projectId}:${key}`;
  const now = Date.now();
  const hit = map[id];
  if (hit && now - Date.parse(hit.at) < TTL_MS) {
    if (hit.pending) return { state: "in_progress" };
    return { state: "replay", status: hit.status, body: hit.body };
  }
  map[id] = { at: new Date(now).toISOString(), status: 0, pending: true };
  const keys = Object.keys(map);
  if (keys.length > MAX_ENTRIES) {
    for (const k of keys) if (now - Date.parse(map[k].at) >= TTL_MS) delete map[k];
  }
  writeStore(store);
  return { state: "new" };
}

export function saveKey(projectId: string, key: string, status: number, body: unknown) {
  const store = readStore();
  const map = (store.idempotency ??= {});
  map[`${projectId}:${key}`] = { at: new Date().toISOString(), status, body };
  writeStore(store);
}

export function releaseKey(projectId: string, key: string) {
  const store = readStore();
  if (store.idempotency) delete store.idempotency[`${projectId}:${key}`];
  writeStore(store);
}
