import { notFound, redirect } from "next/navigation";
import { canAccessProject, type Viewer } from "@/lib/auth";
import { getRemainingCredits } from "@/lib/credits";
import { installStatus, type InstallStatus } from "@/lib/projectView";
import { getServerViewer } from "@/lib/serverAuth";
import { getProjectBySlug, listProjectsForOwner, readStore } from "@/lib/store";
import type { Project, ProjectCustomer, UsageLog } from "@/lib/types";

export async function requireViewer(next = "/dashboard"): Promise<Viewer> {
  const viewer = await getServerViewer();
  if (!viewer) redirect(`/login?next=${encodeURIComponent(next)}`);
  return viewer;
}

export interface SiteSummary {
  project: Project;
  status: InstallStatus;
  customers: number;
  salesUsd: number;
  usageBilledUsd: number;
  modelCostUsd: number;
  requests: number;
  blocked: number;
}

function summarize(project: Project, customers: ProjectCustomer[], logs: UsageLog[]): SiteSummary {
  const metered = logs.filter((l) => l.status === "metered");
  return {
    project,
    status: installStatus(project),
    customers: customers.length,
    salesUsd: customers.reduce((a, c) => a + (c.totalPaidUsd || 0), 0),
    usageBilledUsd: metered.reduce((a, l) => a + l.billedUsd, 0),
    modelCostUsd: metered.reduce((a, l) => a + l.providerCostUsd, 0),
    requests: metered.length,
    blocked: logs.length - metered.length,
  };
}

export function listSitesForViewer(viewer: Viewer): SiteSummary[] {
  const projects = listProjectsForOwner(viewer.kind === "operator" ? null : viewer.user.id);
  const store = readStore();
  return projects
    .map((p) =>
      summarize(
        p,
        store.customers.filter((c) => c.projectId === p.id),
        store.usageLogs.filter((l) => l.projectId === p.id)
      )
    )
    .sort((a, b) => b.project.createdAt.localeCompare(a.project.createdAt));
}

export interface SiteDetail extends SiteSummary {
  customerList: Array<ProjectCustomer & { remaining: number }>;
  logs: UsageLog[];
}

/** Load a website the viewer owns, or 404. */
export async function loadSite(slug: string): Promise<{ viewer: Viewer; site: SiteDetail }> {
  const viewer = await requireViewer(`/dashboard/sites/${slug}`);
  const project = getProjectBySlug(slug);
  if (!project || !canAccessProject(viewer, project)) notFound();
  const store = readStore();
  const customers = store.customers.filter((c) => c.projectId === project.id);
  const logs = store.usageLogs
    .filter((l) => l.projectId === project.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    viewer,
    site: {
      ...summarize(project, customers, logs),
      customerList: customers
        .map((c) => ({ ...c, remaining: getRemainingCredits(c) }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      logs,
    },
  };
}

export const usd = (n: number, digits = 2) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(n);

export const num = (n: number) => new Intl.NumberFormat("en-US").format(n);

export function timeAgo(iso?: string): string {
  if (!iso) return "never";
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

export const STATUS_LABEL: Record<InstallStatus, { label: string; tone: "green" | "indigo" | "amber" }> = {
  connected: { label: "Connected", tone: "green" },
  verified: { label: "Snippet found", tone: "indigo" },
  not_installed: { label: "Not installed", tone: "amber" },
};
