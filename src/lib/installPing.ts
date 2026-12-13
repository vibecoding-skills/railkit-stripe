import { recordInstallationPing } from "@/lib/store";
import { getAppUrl } from "@/lib/stripe";
import type { Project } from "@/lib/types";

function requestOrigin(req: Request): URL | null {
  const raw = req.headers.get("origin") || req.headers.get("referer");
  if (!raw || raw === "null") return null;
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

/**
 * A browser request from the customer's own website (embed widget / public API).
 * Calls coming from Tokentill's own pages (dashboard preview, hosted checkout) don't count.
 */
export function pingFromBrowser(req: Request, project: Project): void {
  try {
    const from = requestOrigin(req);
    if (!from) return;
    const appHost = new URL(getAppUrl(req)).host.toLowerCase();
    if (from.host.toLowerCase() === appHost) return;
    // "Connected" means seen on the website's own domain (or a subdomain).
    const host = from.hostname.toLowerCase();
    const domain = project.domain.toLowerCase();
    const onOwnDomain = host === domain || host.endsWith(`.${domain}`);
    const localDev =
      process.env.NODE_ENV !== "production" && (host === "localhost" || host === "127.0.0.1");
    if (!onOwnDomain && !localDev) return;
    recordInstallationPing(project.id, "browser", from.origin);
  } catch {
    // never block the request on tracking
  }
}

/** A server-to-server call authenticated with the project's secret key. */
export function pingFromServer(project: Project): void {
  try {
    recordInstallationPing(project.id, "server");
  } catch {
    // never block the request on tracking
  }
}
