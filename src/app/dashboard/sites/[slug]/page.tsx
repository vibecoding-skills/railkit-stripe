import Link from "next/link";
import { ArrowRight, Plug } from "lucide-react";
import { Badge, ButtonLink, Card, CardHeader, Stat } from "@/components/ui/primitives";
import { loadSite, num, timeAgo, usd } from "@/lib/dashboardData";
import { modelName } from "@/lib/models";
import { CrossBorderStats } from "@/components/dashboard/CrossBorderStats";

export default async function SiteOverview({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { site } = await loadSite(slug);
  const margin =
    site.usageBilledUsd > 0 ? ((site.usageBilledUsd - site.modelCostUsd) / site.usageBilledUsd) * 100 : null;
  const recent = site.logs.slice(0, 8);
  const base = `/dashboard/sites/${slug}`;

  return (
    <div className="space-y-6">
      {site.status === "not_installed" && (
        <Card className="flex flex-wrap items-center gap-4 border-indigo-200 bg-indigo-50/50 p-5">
          <div className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-white ring-1 ring-indigo-200">
            <Plug className="h-5 w-5 text-indigo-600" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-zinc-900">Finish setting up {site.project.name}</div>
            <div className="text-[13px] text-zinc-600">
              Add the widget to your site and report usage from your server. This page updates as soon as your site
              calls Tokentill.
            </div>
          </div>
          <ButtonLink href={`${base}/install`}>
            Install <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </ButtonLink>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Credit sales" value={usd(site.salesUsd)} hint="Paid through Stripe Checkout" />
        <Stat label="Usage billed" value={usd(site.usageBilledUsd)} hint={`${num(site.requests)} metered requests`} />
        <Stat label="Model cost" value={usd(site.modelCostUsd)} hint="Provider token cost" />
        <Stat
          label="Gross margin"
          value={margin === null ? "—" : `${margin.toFixed(1)}%`}
          hint={`Target ${site.project.targetMarginPercent}%`}
        />
      </div>

      <CrossBorderStats customers={site.customerList} logs={site.logs} />

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <Card>
          <CardHeader
            title="Recent activity"
            description="Latest metered requests from your users"
            action={
              site.logs.length > 0 ? (
                <Link href={`${base}/usage`} className="text-[13px] font-medium text-indigo-600 hover:text-indigo-500">
                  View all
                </Link>
              ) : undefined
            }
          />
          {recent.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-zinc-500">
              No usage yet. Requests appear here once your server reports them.
            </p>
          ) : (
            <ul className="divide-y divide-zinc-100">
              {recent.map((l) => (
                <li key={l.id} className="flex items-center gap-3 px-5 py-3 text-[13px]">
                  <span className="min-w-0 flex-1 truncate font-mono text-zinc-800">{l.externalUserId}</span>
                  <span className="hidden truncate text-zinc-500 sm:block">{modelName(l.modelId)}</span>
                  {l.status === "blocked_402" ? (
                    <Badge tone="red">Blocked · no credits</Badge>
                  ) : (
                    <span className="font-mono tabular-nums text-zinc-900">−{num(l.creditsDeducted)}</span>
                  )}
                  <span className="w-20 text-right text-xs text-zinc-400">{timeAgo(l.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="text-[13px] text-zinc-500">Customers</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums text-zinc-900">{num(site.customers)}</div>
            <Link href={`${base}/customers`} className="mt-2 inline-block text-[13px] font-medium text-indigo-600 hover:text-indigo-500">
              View customers
            </Link>
          </Card>
          <Card className="p-5">
            <div className="text-[13px] text-zinc-500">Flagged buyers</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums text-zinc-900">
              {num(site.customerList.filter((c) => (c.riskFlags?.length ?? 0) > 0).length)}
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              Discount used from another country, a card shared across accounts, or the hourly limit hit.
            </p>
          </Card>
          <Card className="p-5">
            <div className="text-[13px] text-zinc-500">Blocked requests</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums text-zinc-900">{num(site.blocked)}</div>
            <p className="mt-1 text-xs text-zinc-500">Refused with HTTP 402 because the user had no credits.</p>
          </Card>
          <Card className="p-5">
            <div className="text-[13px] text-zinc-500">Last seen on your site</div>
            <div className="mt-1 text-sm font-medium text-zinc-900">
              {timeAgo(
                [site.project.installation?.lastSeenAt, site.project.installation?.lastApiCallAt]
                  .filter((x): x is string => !!x)
                  .sort()
                  .pop()
              )}
            </div>
            <Link href={`${base}/install`} className="mt-2 inline-block text-[13px] font-medium text-indigo-600 hover:text-indigo-500">
              Installation details
            </Link>
          </Card>
        </div>
      </div>
    </div>
  );
}
