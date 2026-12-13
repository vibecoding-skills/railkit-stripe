import type { PromoGrant } from "@/lib/types";

type Balance = {
  creditsGranted: number;
  creditsUsed: number;
  creditsRevoked?: number;
  promos?: PromoGrant[];
};

/** Trial/bonus credits that expired before they were spent. */
export function expiredPromoCredits(c: Balance, now = Date.now()): number {
  return (c.promos ?? []).reduce(
    (a, p) => a + (Date.parse(p.expiresAt) <= now ? Math.max(0, p.credits - p.used) : 0),
    0
  );
}

/** Trial/bonus credits still available, and when the soonest of them expires. */
export function activePromo(c: Balance, now = Date.now()): { credits: number; nextExpiry: string | null } {
  const live = (c.promos ?? []).filter((p) => Date.parse(p.expiresAt) > now && p.used < p.credits);
  const credits = live.reduce((a, p) => a + p.credits - p.used, 0);
  const nextExpiry = live.map((p) => p.expiresAt).sort()[0] ?? null;
  return { credits, nextExpiry };
}

/**
 * Single source of truth for a customer's spendable credit balance.
 * `creditsGranted` includes trial/bonus credits; their unspent part is removed
 * once they expire. `creditsRevoked` holds credits removed by an admin.
 */
export function getRemainingCredits(c: Balance): number {
  return Math.max(0, c.creditsGranted - c.creditsUsed - (c.creditsRevoked ?? 0) - expiredPromoCredits(c));
}

/** Spend `amount` from live trial/bonus credits first, soonest-expiring first. Mutates `c.promos`. */
export function allocatePromoUsage(c: Balance, amount: number, now = Date.now()): void {
  let left = amount;
  const live = (c.promos ?? [])
    .filter((p) => Date.parse(p.expiresAt) > now && p.used < p.credits)
    .sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
  for (const p of live) {
    if (left <= 0) break;
    const take = Math.min(left, p.credits - p.used);
    p.used += take;
    left -= take;
  }
}
