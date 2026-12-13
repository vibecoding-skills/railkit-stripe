import { corsJson, corsOptions, extractApiKey } from "@/lib/cors";
import { creditsUsedThisMonth } from "@/lib/limits";
import { findProjectCustomer, getProjectByApiKey, updateCustomer } from "@/lib/store";

export async function OPTIONS() {
  return corsOptions();
}

/**
 * POST /api/v1/budget  (secret key)
 * { userId, monthlyCredits }  — the most credits this user may spend per calendar
 * month (UTC). 0 removes the budget. Requests over it get HTTP 429 budget_exceeded.
 */
export async function POST(req: Request) {
  const project = getProjectByApiKey(extractApiKey(req) || "");
  if (!project) return corsJson({ error: "invalid_api_key" }, { status: 401 });
  let body: { userId?: unknown; monthlyCredits?: unknown };
  try {
    body = await req.json();
  } catch {
    return corsJson({ error: "invalid_json" }, { status: 400 });
  }
  const userId = typeof body.userId === "string" ? body.userId.trim() : "";
  const budget = Math.floor(Number(body.monthlyCredits));
  if (!userId || !(budget >= 0 && budget <= 1e10)) {
    return corsJson({ error: "invalid_request", message: "Send userId and monthlyCredits (0 removes the budget)." }, { status: 400 });
  }
  const customer = findProjectCustomer(project.id, userId);
  if (!customer) return corsJson({ error: "user_not_found", message: "This user has no credits yet." }, { status: 404 });
  const updated = updateCustomer(customer.id, (c) => ({ ...c, monthlyBudgetCredits: budget || undefined }));
  return corsJson({
    userId: customer.externalUserId,
    monthlyCredits: updated?.monthlyBudgetCredits ?? 0,
    usedThisMonth: creditsUsedThisMonth(customer.id),
  });
}
