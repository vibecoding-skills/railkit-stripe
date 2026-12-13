/** Small in-memory fixed-window limiter, per instance. Enough to slow down guessing. */
const hits = new Map<string, { count: number; resetAt: number }>();

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
}

/** Returns seconds to wait when over the limit, otherwise 0 (and counts the hit). */
export function rateLimit(key: string, limit: number, windowMs: number): number {
  const now = Date.now();
  if (hits.size > 10_000) {
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  }
  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return 0;
  }
  if (entry.count >= limit) return Math.ceil((entry.resetAt - now) / 1000);
  entry.count++;
  return 0;
}
