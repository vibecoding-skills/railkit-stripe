import { NextResponse } from "next/server";
import { setSessionCookie, toPublicUser, verifyPassword } from "@/lib/auth";
import { getUserByEmail } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: { email?: unknown; password?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";

  const user = email ? getUserByEmail(email) : null;
  // Same message for unknown email and wrong password.
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return NextResponse.json({ error: "Incorrect email or password." }, { status: 401 });
  }
  return setSessionCookie(NextResponse.json({ user: toPublicUser(user) }), user.id);
}
