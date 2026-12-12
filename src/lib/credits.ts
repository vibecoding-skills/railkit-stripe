/**
 * Single source of truth for a customer's spendable credit balance.
 * `creditsRevoked` holds credits removed by an admin (e.g. "Set Balance to 0"),
 * so purchase history (`creditsGranted`) and usage (`creditsUsed`) stay accurate.
 */
export function getRemainingCredits(c: {
  creditsGranted: number;
  creditsUsed: number;
  creditsRevoked?: number;
}): number {
  return Math.max(0, c.creditsGranted - c.creditsUsed - (c.creditsRevoked ?? 0));
}
