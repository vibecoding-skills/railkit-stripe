import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const CACHE = "public, max-age=86400, s-maxage=86400";

function letterAvatar(domain: string): NextResponse {
  const letter = (domain.replace(/^www\./i, "")[0] || "?").toUpperCase();
  // Stable hue per domain so each project keeps its colour
  let hash = 0;
  for (const ch of domain) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = hash % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="hsl(${hue},55%,42%)"/><text x="32" y="43" font-family="Inter,Arial,sans-serif" font-size="32" font-weight="700" text-anchor="middle" fill="#fff">${letter.replace(/[<>&"']/g, "")}</text></svg>`;
  return new NextResponse(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml",
      "Cache-Control": CACHE,
      "Access-Control-Allow-Origin": "*",
    },
  });
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const domain = (searchParams.get("domain") || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9.-]/g, "")
    .slice(0, 253);
  if (!domain) return letterAvatar("?");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(
      `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`,
      { redirect: "follow", signal: controller.signal }
    );
    const type = res.headers.get("content-type") || "";
    if (res.ok && type.startsWith("image/")) {
      const body = await res.arrayBuffer();
      return new NextResponse(body, {
        status: 200,
        headers: {
          "Content-Type": type,
          "Cache-Control": CACHE,
          "Access-Control-Allow-Origin": "*",
        },
      });
    }
  } catch {
    // fall through to the letter avatar
  } finally {
    clearTimeout(timeout);
  }
  return letterAvatar(domain);
}
