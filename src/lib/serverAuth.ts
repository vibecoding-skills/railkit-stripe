import crypto from "crypto";
import { cookies } from "next/headers";
import { ADMIN_COOKIE_NAME, getAdminSessionCookieValue } from "@/lib/adminAuth";
import { SESSION_COOKIE_NAME, viewerFromSessionToken, type Viewer } from "@/lib/auth";

/** Resolve the signed-in viewer inside Server Components / pages. */
export async function getServerViewer(): Promise<Viewer | null> {
  const jar = await cookies();
  const adminToken = process.env.RAILKIT_ADMIN_TOKEN?.trim();
  let operator = false;
  const adminCookie = jar.get(ADMIN_COOKIE_NAME)?.value;
  if (adminToken && adminCookie) {
    const expected = Buffer.from(getAdminSessionCookieValue(adminToken));
    const actual = Buffer.from(adminCookie);
    operator = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  }
  return viewerFromSessionToken(jar.get(SESSION_COOKIE_NAME)?.value, operator);
}
