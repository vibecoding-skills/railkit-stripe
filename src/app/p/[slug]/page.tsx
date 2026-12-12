import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { getProjectBySlug } from "@/lib/store";
import HostedPortal from "@/components/HostedPortal";
import { maskApiKey } from "@/lib/adminAuth";
import type { Project } from "@/lib/types";

export const dynamic = "force-dynamic";

type PortalSearchParams = {
  user?: string;
  email?: string;
  session_id?: string;
  canceled?: string;
  return?: string;
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const project = getProjectBySlug(slug);
  return {
    title: project ? `Buy ${project.creditUnitName} · ${project.name}` : "Page not found",
    robots: { index: false, follow: false },
  };
}

/**
 * Only allow returning to the customer's own site (or its subdomains), the
 * RailKit host itself, or localhost. Anything else is ignored so the hosted
 * page can't be used as an open redirect.
 */
function getSafeReturnUrl(
  raw: string | undefined,
  project: Pick<Project, "domain">,
  railkitHost: string
): string | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  const hostname = url.hostname.toLowerCase();
  const domain = project.domain.trim().toLowerCase();
  const allowed =
    (domain !== "" && (hostname === domain || hostname.endsWith(`.${domain}`))) ||
    (railkitHost !== "" && hostname === railkitHost) ||
    hostname === "localhost" ||
    hostname === "127.0.0.1";
  return allowed ? url.toString() : null;
}

function hostnameFromHostHeader(host: string): string {
  const value = host.split(",")[0].trim().toLowerCase();
  if (value.startsWith("[")) {
    // IPv6 literal, e.g. [::1]:3000
    const end = value.indexOf("]");
    return end > 0 ? value.slice(0, end + 1) : value;
  }
  return value.split(":")[0];
}

export default async function ProjectPortalPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<PortalSearchParams>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const project = getProjectBySlug(slug);

  if (!project) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-6 text-center text-slate-900">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <p className="text-sm font-medium text-slate-500">404</p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight">
            This page doesn&apos;t exist
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            The link may be incorrect or the page may have been removed.
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            Go to homepage
          </Link>
        </div>
      </main>
    );
  }

  const h = await headers();
  const railkitHost = hostnameFromHostHeader(
    h.get("x-forwarded-host") || h.get("host") || ""
  );
  const safeReturnUrl = getSafeReturnUrl(sp.return, project, railkitHost);

  // Never serialize the raw project API key into this public page's RSC payload.
  const publicProject = {
    ...project,
    apiKey: "",
    apiKeyMasked: maskApiKey(project.apiKey),
  };

  return (
    <HostedPortal
      project={publicProject}
      initialUserId={sp.user || ""}
      initialEmail={sp.email || ""}
      initialSessionId={sp.session_id || ""}
      initialCanceled={sp.canceled === "1"}
      returnUrl={safeReturnUrl ?? ""}
      continueUrl={safeReturnUrl ?? project.websiteUrl}
    />
  );
}
