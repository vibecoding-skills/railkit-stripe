import { ExternalLink } from "lucide-react";
import { SiteTabs } from "@/components/dashboard/SiteTabs";
import { Badge, Dot } from "@/components/ui/primitives";
import { loadSite, STATUS_LABEL } from "@/lib/dashboardData";
import { getProjectBySlug } from "@/lib/store";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return { title: getProjectBySlug(slug)?.name ?? "Website" };
}

export default async function SiteLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { site, viewer } = await loadSite(slug);
  const readOnly = !!site.project.demoLocked && viewer.kind !== "operator";
  const p = site.project;
  const st = STATUS_LABEL[site.status];
  return (
    <div className="mx-auto max-w-5xl">
      {readOnly && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-[13px] text-amber-900">
          Shared demo website: change anything you like (pricing, plans, trials, webhooks, Stripe key). Only deleting it is turned off.{" "}
          <a href="/dashboard/new" className="font-medium underline">Add your own website</a> to start fresh.
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={p.faviconUrl} alt="" width={40} height={40} className="h-10 w-10 rounded-lg border border-zinc-200 bg-white" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-xl font-semibold tracking-tight text-zinc-900">{p.name}</h1>
            <Badge tone={st.tone}>
              <Dot tone={st.tone} /> {st.label}
            </Badge>
          </div>
          <a
            href={p.websiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[13px] text-zinc-500 hover:text-zinc-900"
          >
            {p.domain} <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>
      </div>
      <div className="mt-5 border-b border-zinc-200">
        <SiteTabs slug={p.slug} />
      </div>
      <div className="pt-6">{children}</div>
    </div>
  );
}
