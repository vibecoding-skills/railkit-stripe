import { readStore, updateCustomer } from "@/lib/store";
import { notifyOwner } from "@/lib/ownerWebhooks";
import type { Project, ProjectCustomer } from "@/lib/types";

const HOUR = 60 * 60 * 1000;

export interface LimitHit {
  usedLastHour: number;
  cap: number;
  retryAfterSec: number;
}

/** Credits a customer spent since the start of this calendar month (UTC). */
export function creditsUsedThisMonth(customerId: string): number {
  const now = new Date();
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  return readStore()
    .usageLogs.filter((l) => l.customerId === customerId && l.status === "metered" && Date.parse(l.createdAt) >= start)
    .reduce((a, l) => a + l.creditsDeducted, 0);
}

/** The user's own monthly budget, if set and this request would go over it. */
export function checkMonthlyBudget(customer: ProjectCustomer, creditsWanted: number): { used: number; budget: number } | null {
  const budget = customer.monthlyBudgetCredits ?? 0;
  if (!(budget > 0)) return null;
  const used = creditsUsedThisMonth(customer.id);
  return used + Math.max(0, creditsWanted) > budget ? { used, budget } : null;
}

/**
 * Per-buyer hourly credit cap. Returns why a request must wait, or null.
 * The first refusal in an hour also flags the buyer for the owner.
 */
export function checkHourlyCap(project: Project, customer: ProjectCustomer, creditsWanted: number): LimitHit | null {
  const cap = project.maxCreditsPerUserPerHour ?? 0;
  if (!(cap > 0)) return null;
  const since = Date.now() - HOUR;
  const recent = readStore().usageLogs.filter(
    (l) => l.customerId === customer.id && l.status === "metered" && Date.parse(l.createdAt) >= since
  );
  const used = recent.reduce((a, l) => a + l.creditsDeducted, 0);
  if (used + Math.max(0, creditsWanted) <= cap) return null;

  const oldest = recent.map((l) => Date.parse(l.createdAt)).sort((a, b) => a - b)[0] ?? Date.now();
  const retryAfterSec = Math.max(1, Math.ceil((oldest + HOUR - Date.now()) / 1000));
  const alreadyFlagged = customer.riskFlags?.some((f) => f.type === "usage_spike" && Date.parse(f.at) >= since);
  if (!alreadyFlagged) {
    updateCustomer(customer.id, (c) => ({
      ...c,
      riskFlags: [
        ...(c.riskFlags ?? []),
        {
          type: "usage_spike" as const,
          at: new Date().toISOString(),
          detail: `Hit the hourly limit: ${used.toLocaleString()} of ${cap.toLocaleString()} ${project.creditUnitName} used in the last hour. Further requests were refused.`,
        },
      ].slice(-20),
    }));
  }
  if (!alreadyFlagged) {
    void notifyOwner(project, "buyer.flagged", {
      userId: customer.externalUserId,
      flags: [{ type: "usage_spike", detail: `Hit the hourly limit of ${cap} credits.` }],
    });
  }
  return { usedLastHour: used, cap, retryAfterSec };
}
