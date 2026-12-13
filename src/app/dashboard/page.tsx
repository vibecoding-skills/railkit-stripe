import Link from "next/link";
import { ArrowRight, Globe2, Plus } from "lucide-react";
import { Badge, ButtonLink, Card, Dot } from "@/components/ui/primitives";
import { listSitesForViewer, num, requireViewer, STATUS_LABEL, usd } from "@/lib/dashboardData";
import { StartHere } from "@/components/dashboard/StartHere";
import { HowItWorks } from "@/components/dashboard/HowItWorks";

export default async function DashboardHome() {
  const viewer = await requireViewer();
  const sites = listSitesForViewer(viewer);
  const firstName = viewer.user.name.split(" ")[0];

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
            {sites.length ? "Websites" : `Welcome, ${firstName}`}
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            {sites.length
              ? "Each website has its own pricing, customers and Stripe billing."
              : "Add your first website to start selling AI usage as credits."}
          </p>
        </div>
        {sites.length > 0 && (
          <ButtonLink href="/dashboard/new">
            <Plus className="h-4 w-4" aria-hidden="true" /> Add website
          </ButtonLink>
        )}
      </div>

      <StartHere demoSlug={sites.find((s) => s.project.demoLocked)?.project.slug ?? null} />

      {sites.length === 0 ? (
        <Card className="mt-8 px-6 py-14 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50">
            <Globe2 className="h-6 w-6 text-indigo-600" aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-semibold text-zinc-900">No websites yet</h2>
          <p className="mx-auto mt-1.5 max-w-sm text-sm text-zinc-500">
            Enter your website&apos;s URL. Tokentill will price your credits and set up Stripe — it
            takes about a minute.
          </p>
          <ButtonLink href="/dashboard/new" className="mt-6">
            <Plus className="h-4 w-4" aria-hidden="true" /> Add website
          </ButtonLink>
          <ol className="mx-auto mt-10 grid max-w-2xl gap-4 text-left sm:grid-cols-3">
            {[
              ["Add your website", "Pick your models and margin."],
              ["Install the snippet", "One script tag and one API call."],
              ["Get paid", "Users buy credits with Stripe."],
            ].map(([t, d], i) => (
              <li key={t} className="rounded-lg border border-zinc-200 p-4">
                <div className="text-xs font-semibold text-zinc-400">Step {i + 1}</div>
                <div className="mt-1 text-sm font-medium text-zinc-900">{t}</div>
                <div className="mt-0.5 text-xs text-zinc-500">{d}</div>
              </li>
            ))}
          </ol>
        </Card>
      ) : (
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {sites.map((s) => {
            const st = STATUS_LABEL[s.status];
            return (
              <Link
                key={s.project.id}
                href={`/dashboard/sites/${s.project.slug}`}
                className="group rounded-xl border border-zinc-200 bg-white p-5 transition hover:border-zinc-300 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-indigo-600"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={s.project.faviconUrl} alt="" width={36} height={36} className="h-9 w-9 flex-none rounded-lg border border-zinc-100" />
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-zinc-900">{s.project.name}</div>
                      <div className="truncate text-[13px] text-zinc-500">{s.project.domain}</div>
                    </div>
                  </div>
                  <Badge tone={st.tone}>
                    <Dot tone={st.tone} /> {st.label}
                  </Badge>
                </div>
                <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-zinc-100 pt-4">
                  <div>
                    <dt className="text-xs text-zinc-500">Credit sales</dt>
                    <dd className="mt-0.5 font-semibold tabular-nums text-zinc-900">{usd(s.salesUsd)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-zinc-500">Customers</dt>
                    <dd className="mt-0.5 font-semibold tabular-nums text-zinc-900">{num(s.customers)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-zinc-500">Requests</dt>
                    <dd className="mt-0.5 font-semibold tabular-nums text-zinc-900">{num(s.requests)}</dd>
                  </div>
                </dl>
                {s.status === "not_installed" && (
                  <div className="mt-4 flex items-center gap-1 text-[13px] font-medium text-indigo-600">
                    Finish installation <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" aria-hidden="true" />
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      )}

      <HowItWorks />
    </div>
  );
}
