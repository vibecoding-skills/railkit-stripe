/**
 * A return link is only honoured when it points back at the customer's own
 * website (or a subdomain), Tokentill itself, or a local dev server.
 */
export function allowedReturnUrl(raw: string | null | undefined, domain: string, railkitHost: string): string | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  const hostname = url.hostname.toLowerCase();
  const d = domain.trim().toLowerCase();
  const allowed =
    (d !== "" && (hostname === d || hostname.endsWith(`.${d}`))) ||
    (railkitHost !== "" && hostname === railkitHost.toLowerCase()) ||
    hostname === "localhost" ||
    hostname === "127.0.0.1";
  return allowed ? url.toString() : null;
}
