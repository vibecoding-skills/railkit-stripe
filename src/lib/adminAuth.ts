import crypto from "crypto";
import { NextResponse } from "next/server";

export const ADMIN_COOKIE_NAME = "rk_admin_session";

function getConfiguredAdminToken(): string | null {
  const raw = process.env.RAILKIT_ADMIN_TOKEN?.trim();
  return raw && raw.length > 0 ? raw : null;
}

export function isAdminProtected(): boolean {
  return Boolean(getConfiguredAdminToken());
}

export function getAdminSessionCookieValue(token: string): string {
  return crypto
    .createHmac("sha256", token)
    .update("railkit-session")
    .digest("hex");
}

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function parseCookieHeader(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function verifyAdminToken(candidate: string): boolean {
  const configured = getConfiguredAdminToken();
  if (!configured) return true;
  const clean = candidate.trim();
  if (!clean) return false;
  return timingSafeEqualString(clean, configured);
}

export function isAdminRequest(req: Request): boolean {
  const configured = getConfiguredAdminToken();
  // Dev-friendly fallback when RAILKIT_ADMIN_TOKEN is not configured
  if (!configured) {
    return true;
  }

  // 1. Check x-admin-token header
  const headerToken = req.headers.get("x-admin-token")?.trim();
  if (headerToken && timingSafeEqualString(headerToken, configured)) {
    return true;
  }

  // 2. Check Authorization: Bearer <token>
  const authHeader = req.headers.get("authorization")?.trim();
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const bearerToken = authHeader.slice(7).trim();
    if (bearerToken && timingSafeEqualString(bearerToken, configured)) {
      return true;
    }
  }

  // 3. Check rk_admin_session cookie (HMAC-SHA256 derived value)
  const cookies = parseCookieHeader(req.headers.get("cookie"));
  const sessionCookie = cookies[ADMIN_COOKIE_NAME];
  if (sessionCookie) {
    const expectedCookie = getAdminSessionCookieValue(configured);
    if (timingSafeEqualString(sessionCookie, expectedCookie)) {
      return true;
    }
  }

  return false;
}

export function requireAdmin(req: Request): NextResponse | null {
  if (!isAdminRequest(req)) {
    return NextResponse.json(
      {
        error:
          "Admin authentication required. Provide x-admin-token header or sign in via Admin Lock.",
      },
      { status: 401 }
    );
  }
  return null;
}

export function maskApiKey(apiKey: string): string {
  const suffix = apiKey && apiKey.length >= 4 ? apiKey.slice(-4) : "••••";
  return `rk_proj_••••${suffix}`;
}
