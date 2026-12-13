import { maskApiKey } from "@/lib/adminAuth";
import type { Viewer } from "@/lib/auth";
import type { Project } from "@/lib/types";

/** How long after the last ping a website still counts as "connected". */
export const CONNECTED_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

export type InstallStatus = "connected" | "verified" | "not_installed";

export function installStatus(project: Project): InstallStatus {
  const inst = project.installation;
  const now = Date.now();
  const recent = (iso?: string) => !!iso && now - Date.parse(iso) < CONNECTED_WINDOW_MS;
  if (recent(inst?.lastSeenAt) || recent(inst?.lastApiCallAt)) return "connected";
  if (inst?.verifiedAt) return "verified";
  return "not_installed";
}

/** Project as returned to its owner: secret key included only for the owner. */
export function projectForViewer(project: Project, viewer: Viewer | null) {
  const isOwner =
    !!viewer && (viewer.kind === "operator" || project.ownerId === viewer.user.id);
  const { stripeConnection, ownerWebhook, ...rest } = project;
  void ownerWebhook;
  return {
    ...rest,
    // Encrypted key and webhook secret never leave the server.
    stripeAccount: stripeConnection
      ? {
          accountId: stripeConnection.accountId,
          accountName: stripeConnection.accountName,
          country: stripeConnection.country,
          livemode: stripeConnection.livemode,
          keyType: stripeConnection.keyType,
          keyLast4: stripeConnection.keyLast4,
          webhook: !!stripeConnection.webhookEndpointId,
          connectedAt: stripeConnection.connectedAt,
        }
      : null,
    apiKey: isOwner ? project.apiKey : "",
    apiKeyMasked: maskApiKey(project.apiKey),
    installStatus: installStatus(project),
  };
}
