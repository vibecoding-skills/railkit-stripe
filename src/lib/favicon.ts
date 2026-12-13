/** Tokentill-served favicon URL (always 200: real icon or a letter-avatar fallback). */
export function faviconPath(domain: string): string {
  return `/api/favicon?domain=${encodeURIComponent(domain)}`;
}

/** Legacy projects stored Google's s2 URL directly, which 404s for unknown domains. */
export function normalizeFaviconUrl(faviconUrl: string, domain: string): string {
  if (!faviconUrl || /google\.com\/s2\/favicons/i.test(faviconUrl)) {
    return faviconPath(domain);
  }
  return faviconUrl;
}
