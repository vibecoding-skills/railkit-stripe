import { NextResponse } from "next/server";
import { isAdminProtected, isAdminRequest } from "@/lib/adminAuth";
import { getProjectBySlug, getUserByEmail, updateProjectBySlug } from "@/lib/store";

/**
 * Operator only: give an account a website as a read-only demo.
 * Body: { slug, email, locked?: boolean }
 */
export async function POST(req: Request) {
  if (!isAdminProtected() || !isAdminRequest(req)) {
    return NextResponse.json({ error: "Operator access required." }, { status: 401 });
  }
  let body: { slug?: unknown; email?: unknown; locked?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const slug = typeof body.slug === "string" ? body.slug : "";
  const email = typeof body.email === "string" ? body.email : "";
  const user = getUserByEmail(email);
  if (!getProjectBySlug(slug) || !user) {
    return NextResponse.json({ error: "Website or account not found." }, { status: 404 });
  }
  const locked = body.locked !== false;
  const updated = updateProjectBySlug(slug, (p) => ({ ...p, ownerId: user.id, demoLocked: locked }));
  return NextResponse.json({ slug, ownerEmail: user.email, demoLocked: updated?.demoLocked ?? false });
}
