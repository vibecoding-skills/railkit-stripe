import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  getAdminSessionCookieValue,
  isAdminProtected,
  isAdminRequest,
  verifyAdminToken,
} from "@/lib/adminAuth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return NextResponse.json({
    authenticated: isAdminRequest(req),
    adminProtected: isAdminProtected(),
  });
}

export async function POST(req: Request) {
  const configuredToken = process.env.RAILKIT_ADMIN_TOKEN?.trim();

  if (!configuredToken) {
    return NextResponse.json({
      ok: true,
      authenticated: true,
      adminProtected: false,
    });
  }

  let body: { token?: unknown };
  try {
    body = (await req.json()) as { token?: unknown };
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body." },
      { status: 400 }
    );
  }

  const candidate = typeof body.token === "string" ? body.token : "";
  if (!verifyAdminToken(candidate)) {
    return NextResponse.json(
      { error: "Invalid admin token." },
      { status: 401 }
    );
  }

  const res = NextResponse.json({
    ok: true,
    authenticated: true,
    adminProtected: true,
  });

  res.cookies.set({
    name: ADMIN_COOKIE_NAME,
    value: getAdminSessionCookieValue(configuredToken),
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 86400,
  });

  return res;
}

export async function DELETE() {
  const res = NextResponse.json({
    ok: true,
    authenticated: !isAdminProtected(),
    adminProtected: isAdminProtected(),
  });

  res.cookies.set({
    name: ADMIN_COOKIE_NAME,
    value: "",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });

  return res;
}
