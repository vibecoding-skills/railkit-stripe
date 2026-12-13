import { NextResponse } from "next/server";
import { authorizeCustomer } from "@/lib/auth";
import { grantPromo } from "@/lib/promo";
import { getProjectById } from "@/lib/store";

/** Owner gives a buyer bonus credits that expire (goodwill, support, referral). */
export async function POST(req: Request) {
  let body: { customerId?: string; credits?: unknown; days?: unknown; note?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const auth = authorizeCustomer(req, body.customerId);
  if ("error" in auth) return auth.error;
  const credits = Math.floor(Number(body.credits));
  const days = Math.floor(Number(body.days) || 30);
  if (!(credits > 0 && credits <= 10_000_000) || !(days >= 1 && days <= 365)) {
    return NextResponse.json({ error: "Enter 1–10,000,000 credits and 1–365 days." }, { status: 400 });
  }
  const project = getProjectById(auth.customer.projectId);
  if (!project) return NextResponse.json({ error: "Website not found." }, { status: 404 });
  const updated = await grantPromo(
    project,
    auth.customer,
    credits,
    days,
    "bonus",
    typeof body.note === "string" ? body.note.slice(0, 80) : undefined
  );
  return NextResponse.json({ ok: true, promos: updated?.promos ?? [] });
}
