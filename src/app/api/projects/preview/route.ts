import { NextResponse } from "next/server";
import { getViewer, unauthorized } from "@/lib/auth";
import { fetchWebsiteMetadata } from "@/lib/onboard";
import { BlockedUrlError } from "@/lib/safeFetch";

export const dynamic = "force-dynamic";

/** Step 1 of "Add website": look up the site's name/description before provisioning. */
export async function POST(req: Request) {
  if (!getViewer(req)) return unauthorized();
  let body: { websiteUrl?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const url = typeof body.websiteUrl === "string" ? body.websiteUrl.trim() : "";
  if (!url) {
    return NextResponse.json({ error: "Enter your website URL." }, { status: 400 });
  }
  try {
    const meta = await fetchWebsiteMetadata(url);
    if (!meta.domain.includes(".")) {
      return NextResponse.json(
        { error: "Enter a full domain, like example.com." },
        { status: 400 }
      );
    }
    return NextResponse.json({ site: meta });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof BlockedUrlError
            ? err.message
            : "That doesn't look like a valid URL. Try something like example.com.",
      },
      { status: 400 }
    );
  }
}
