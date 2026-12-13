import { headers } from "next/headers";

/** Public origin of this Tokentill deployment, for snippets shown to users. */
export async function getRequestOrigin(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  if (host) {
    const proto =
      h.get("x-forwarded-proto") || (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
    return `${proto}://${host}`;
  }
  return (configured || "http://localhost:3000").replace(/\/+$/, "");
}
