import crypto from "crypto";

/**
 * AES-256-GCM for secrets Tokentill must store (owners' Stripe keys and webhook
 * secrets). The key comes from RAILKIT_ENCRYPTION_KEY, or is derived from the
 * session secret / admin token when that isn't set.
 */
function key(): Buffer {
  const base =
    process.env.RAILKIT_ENCRYPTION_KEY?.trim() ||
    process.env.RAILKIT_SESSION_SECRET?.trim() ||
    process.env.RAILKIT_ADMIN_TOKEN?.trim();
  if (!base) throw new Error("Set RAILKIT_ENCRYPTION_KEY to store Stripe keys.");
  return crypto.createHash("sha256").update(`railkit-secrets-v1:${base}`).digest();
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${enc.toString("base64url")}`;
}

export function decryptSecret(blob: string): string {
  const [v, iv, tag, data] = blob.split(".");
  if (v !== "v1" || !iv || !tag || !data) throw new Error("Unreadable stored secret.");
  const d = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
}
