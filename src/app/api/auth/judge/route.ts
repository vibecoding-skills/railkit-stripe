import { NextResponse } from "next/server";
import { setSessionCookie, toPublicUser } from "@/lib/auth";
import { getUserByEmail } from "@/lib/store";
import { clientIp, rateLimit } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

/** One-click sign-in to the shared judges' demo account (sandbox Stripe only; delete is turned off). */
const JUDGE_EMAIL = (process.env.JUDGE_EMAIL || "judges@tokentill.io").toLowerCase();

export async function POST(req: Request) {
  if (process.env.JUDGE_LOGIN_DISABLED === "1") {
    return NextResponse.json({ error: "Judge sign-in is turned off." }, { status: 404 });
  }
  const wait = rateLimit(`judge:ip:${clientIp(req)}`, 30, 10 * 60_000);
  if (wait > 0) {
    return NextResponse.json({ error: "Too many attempts. Try again in a few minutes." }, { status: 429 });
  }
  const user = getUserByEmail(JUDGE_EMAIL);
  if (!user) return NextResponse.json({ error: "The judges' account isn't set up." }, { status: 404 });
  return setSessionCookie(NextResponse.json({ user: toPublicUser(user) }), user.id);
}
