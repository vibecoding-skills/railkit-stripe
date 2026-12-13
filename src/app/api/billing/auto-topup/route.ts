import { NextResponse } from "next/server";
import { authorizeCustomer } from "@/lib/auth";
import { updateCustomer } from "@/lib/store";

/** Owner turns a buyer's auto top-up off (turning it on needs the buyer at Checkout). */
export async function POST(req: Request) {
  let body: { customerId?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const auth = authorizeCustomer(req, body.customerId);
  if ("error" in auth) return auth.error;
  const updated = updateCustomer(auth.customer.id, (c) => ({
    ...c,
    autoTopUp: c.autoTopUp && { ...c.autoTopUp, enabled: false, pendingSince: undefined },
  }));
  return NextResponse.json({ ok: true, autoTopUp: updated?.autoTopUp ?? null });
}
