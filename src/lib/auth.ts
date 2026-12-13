import crypto from "crypto";
import { NextResponse } from "next/server";
import { isAdminProtected, isAdminRequest } from "@/lib/adminAuth";
import { getCustomerById, getProjectById, getUserById } from "@/lib/store";
import type { Project, ProjectCustomer, PublicUser, User } from "@/lib/types";

export const SESSION_COOKIE_NAME = "rk_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

// ── Passwords (scrypt) ──────────────────────────────────────────────────────

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltHex, hashHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, "hex"), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

// ── Signed session cookie ───────────────────────────────────────────────────

let devSecret: string | null = null;

function sessionSecret(): string {
  const explicit = process.env.RAILKIT_SESSION_SECRET?.trim();
  if (explicit) return explicit;
  const admin = process.env.RAILKIT_ADMIN_TOKEN?.trim();
  if (admin) {
    return crypto.createHmac("sha256", admin).update("railkit-user-session-v1").digest("hex");
  }
  // Local dev without any secret configured: per-process random secret.
  devSecret ??= crypto.randomBytes(32).toString("hex");
  return devSecret;
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

export function createSessionToken(userId: string): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function readSessionToken(token: string | undefined | null): string | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = sign(payload);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      uid?: string;
      exp?: number;
    };
    if (!data.uid || !data.exp || data.exp < Date.now() / 1000) return null;
    return data.uid;
  } catch {
    return null;
  }
}

export function setSessionCookie(res: NextResponse, userId: string): NextResponse {
  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: createSessionToken(userId),
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  return res;
}

export function clearSessionCookie(res: NextResponse): NextResponse {
  res.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}

// ── Viewer resolution ───────────────────────────────────────────────────────

/**
 * Who is making the request:
 * - "user": a signed-in Tokentill account (sees only websites it owns)
 * - "operator": the platform operator (RAILKIT_ADMIN_TOKEN), sees every website
 */
export type Viewer =
  | { kind: "user"; user: PublicUser }
  | { kind: "operator"; user: PublicUser };

export function toPublicUser(user: User): PublicUser {
  return { id: user.id, email: user.email, name: user.name };
}

const OPERATOR_USER: PublicUser = {
  id: "operator",
  email: "operator@railkit",
  name: "Platform operator",
};

function parseCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return part.slice(idx + 1).trim();
      }
    }
  }
  return null;
}

export function viewerFromSessionToken(
  token: string | null | undefined,
  operator: boolean
): Viewer | null {
  const uid = readSessionToken(token);
  const user = uid ? getUserById(uid) : null;
  if (user) {
    return operator
      ? { kind: "operator", user: toPublicUser(user) }
      : { kind: "user", user: toPublicUser(user) };
  }
  return operator ? { kind: "operator", user: OPERATOR_USER } : null;
}

export function getViewer(req: Request): Viewer | null {
  // Operator access only counts when an admin token is actually configured.
  const operator = isAdminProtected() && isAdminRequest(req);
  return viewerFromSessionToken(
    parseCookie(req.headers.get("cookie"), SESSION_COOKIE_NAME),
    operator
  );
}

export function canAccessProject(viewer: Viewer | null, project: Project): boolean {
  if (!viewer) return false;
  if (viewer.kind === "operator") return true;
  return project.ownerId === viewer.user.id;
}

export function unauthorized(message = "Sign in to continue."): NextResponse {
  return NextResponse.json({ error: message }, { status: 401 });
}

export function forbidden(message = "You don't have access to this website."): NextResponse {
  return NextResponse.json({ error: message }, { status: 404 });
}

/** True when this viewer may not delete the website (shared demo). */
export function readOnlyFor(viewer: Viewer | null, project: { demoLocked?: boolean }): boolean {
  return !!project.demoLocked && viewer?.kind !== "operator";
}

export function readOnlyResponse(): NextResponse {
  return NextResponse.json(
    { error: "This is the shared demo website, so it can't be deleted. Add your own website to try deleting one." },
    { status: 403 }
  );
}

/** Resolve a customer only if it belongs to a website the viewer can access. */
export function authorizeCustomer(
  req: Request,
  customerId: string | null | undefined
): { customer: ProjectCustomer } | { error: NextResponse } {
  const viewer = getViewer(req);
  if (!viewer) return { error: unauthorized() };
  const customer = customerId ? getCustomerById(customerId) : null;
  const project = customer ? getProjectById(customer.projectId) : null;
  if (!customer || !project || !canAccessProject(viewer, project)) {
    return { error: NextResponse.json({ error: "Customer not found." }, { status: 404 }) };
  }
  return { customer };
}
