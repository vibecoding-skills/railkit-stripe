import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { CustomerBilling } from "@/components/dashboard/CustomerBilling";
import { CopyButton } from "@/components/ui/CodeBlock";
import { Card, CardHeader, Stat } from "@/components/ui/primitives";
import { loadSite, num, timeAgo, usd } from "@/lib/dashboardData";
import { modelName } from "@/lib/models";
import { projectLivemode, stripeDashboardUrl } from "@/lib/stripe";
import { AutoTopUpOff } from "@/components/dashboard/AutoTopUpOff";
import { BonusForm } from "@/components/dashboard/BonusForm";
import { Badge } from "@/components/ui/primitives";

export default async function CustomerPage({
  params,
}: {
  params: Promise<{ slug: string; customerId: string }>;
}) {
  const { slug, customerId } = await params;
  const { site } = await loadSite(slug);
  const c = site.customerList.find((x) => x.id === customerId);
  if (!c) notFound();
  const logs = site.logs.filter((l) => l.customerId === c.id).slice(0, 25);
  const livemode = projectLivemode(site.project);
  const at = c.autoTopUp;
  const money = (minor: number, cur: string) => {
    const major = cur.toLowerCase() === "jpy" ? minor : minor / 100;
    try {
      return new Intl.NumberFormat("en-US", { style: "currency", currency: cur.toUpperCase() }).format(major);
    } catch {
      return `${major} ${cur.toUpperCase()}`;
    }
  };
  const isStripe = !c.stripeCustomerId.startsWith("cus_local_");

  return (
    <div className="space-y-6">
      <Link href={`/dashboard/sites/${slug}/customers`} className="inline-flex items-center gap-1 text-[13px] text-zinc-500 hover:text-zinc-900">
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Customers
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold text-zinc-900">{c.email}</h2>
          <div className="font-mono text-xs text-zinc-500">{c.externalUserId}</div>
        </div>
        {isStripe && (
          <a
            href={stripeDashboardUrl(`/customers/${c.stripeCustomerId}`, livemode)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[13px] font-medium text-indigo-600 hover:text-indigo-500"
          >
            View in Stripe <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Balance" value={num(c.remaining)} hint={site.project.creditUnitName} />
        <Stat label="Purchased" value={num(c.creditsGranted)} hint={`${usd(c.totalPaidUsd)} paid`} />
        <Stat label="Used" value={num(c.creditsUsed)} hint={`${usd(c.totalBilledUsd)} of usage`} />
        <Stat label="Currency" value={c.currency.toUpperCase()} hint={c.plan?.status === "active" ? `${c.plan.name} plan · renews ${new Date(c.plan.currentPeriodEnd).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : `Customer since ${timeAgo(c.createdAt)}`} />
      </div>

      <CustomerBilling
        customerId={c.id}
        hasSubscription={!!c.subscriptionId}
        hasTestClock={!!c.testClockId}
        testMode={!livemode}
        invoice={c.finalizedInvoice}
        returnPath={`/dashboard/sites/${slug}/customers/${c.id}`}
      />

      {(c.riskFlags?.length ?? 0) > 0 && (
        <Card className="border-red-200">
          <CardHeader
            title="Possible abuse"
            description="Found when this buyer paid. Check the payment in Stripe before acting."
            action={<Badge tone="red">{c.riskFlags!.length} flag{c.riskFlags!.length === 1 ? "" : "s"}</Badge>}
          />
          <ul className="divide-y divide-zinc-100">
            {[...c.riskFlags!].reverse().map((f, i) => (
              <li key={i} className="px-5 py-3 text-[13px]">
                <div className="font-medium text-zinc-900">
                  {f.type === "country_mismatch"
                    ? "Regional discount used from another country"
                    : f.type === "shared_card"
                      ? "Card shared across accounts"
                      : "Unusual usage"}
                </div>
                <div className="text-zinc-600">{f.detail}</div>
                <div className="mt-0.5 text-xs text-zinc-400">{timeAgo(f.at)}</div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <CardHeader
          title="Free and bonus credits"
          description="Spent before paid credits. Unused ones expire, in Tokentill and in Stripe (promotional credit grants)."
        />
        {(c.promos?.length ?? 0) === 0 ? (
          <p className="px-5 py-4 text-[13px] text-zinc-500">No trial or bonus credits yet.</p>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {[...c.promos!].reverse().map((p, i) => {
              const expired = Date.parse(p.expiresAt) <= Date.now();
              return (
                <li key={i} className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 text-[13px]">
                  <span className="text-zinc-900">
                    {p.source === "trial" ? "Free trial" : "Bonus"}
                    {p.note && p.source !== "trial" ? ` · ${p.note}` : ""}:{" "}
                    <span className="tabular-nums">{num(p.credits)}</span> {site.project.creditUnitName}
                  </span>
                  <span className="tabular-nums text-zinc-500">
                    {num(p.used)} used ·{" "}
                    {expired
                      ? `expired, ${num(Math.max(0, p.credits - p.used))} unused`
                      : `expires ${new Date(p.expiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`}
                    {p.stripeGrantId ? " · in Stripe" : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <BonusForm customerId={c.id} unit={site.project.creditUnitName} />
      </Card>

      <Card>
        <CardHeader
          title="Auto top-up"
          description="Buyers opt in at checkout. Tokentill charges their saved card off-session when their balance runs low."
          action={
            at?.enabled ? (
              <Badge tone="green">On</Badge>
            ) : at ? (
              <Badge tone={at.lastError ? "red" : "neutral"}>{at.lastError ? "Stopped" : "Off"}</Badge>
            ) : (
              <Badge tone="neutral">Not set up</Badge>
            )
          }
        />
        {at ? (
          <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 text-[13px]">
            <div className="space-y-1 text-zinc-600">
              <div>
                Buys <span className="font-medium text-zinc-900">{num(at.credits)} {site.project.creditUnitName}</span> for{" "}
                <span className="font-medium text-zinc-900">{money(at.amountMinor, at.currency)}</span> when the balance drops
                below <span className="font-medium text-zinc-900">{num(at.thresholdCredits)}</span>.
              </div>
              <div>
                {at.count ? `${at.count} automatic charge${at.count === 1 ? "" : "s"}, last ${timeAgo(at.lastChargedAt)}` : "No automatic charges yet"}
                {at.lastPaymentIntentId && isStripe && (
                  <>
                    {" · "}
                    <a
                      href={stripeDashboardUrl(`/payments/${at.lastPaymentIntentId}`, livemode)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-indigo-600 hover:text-indigo-500"
                    >
                      Last payment in Stripe
                    </a>
                  </>
                )}
              </div>
              {at.lastError && <div className="text-red-700">Stopped: {at.lastError}</div>}
            </div>
            {at.enabled && <AutoTopUpOff customerId={c.id} />}
          </div>
        ) : (
          <p className="px-5 py-4 text-[13px] text-zinc-500">
            {c.currency.toLowerCase() === "inr"
              ? "Not available for INR payments: Indian cards need an RBI e-mandate for saved-card charges."
              : "This buyer hasn't opted in yet. They can tick “Auto top-up” when they buy credits."}
          </p>
        )}
      </Card>

      <Card>
        <CardHeader title="License key" description="Issued with the customer's first purchase. Your app can use it to identify paying users." />
        <div className="flex items-center justify-between gap-3 px-5 py-4">
          <code className="truncate font-mono text-[13px] text-zinc-800">{c.licenseKey}</code>
          <CopyButton value={c.licenseKey} />
        </div>
      </Card>

      <Card>
        <CardHeader title="Recent requests" />
        {logs.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-zinc-500">No requests from this customer yet.</p>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {logs.map((l) => (
              <li key={l.id} className="flex items-center gap-3 px-5 py-2.5 text-[13px]">
                <span className="flex-1 text-zinc-600">{modelName(l.modelId)}</span>
                <span className="font-mono tabular-nums text-zinc-900">
                  {l.status === "blocked_402" ? "402" : `−${num(l.creditsDeducted)}`}
                </span>
                <span className="w-20 text-right text-xs text-zinc-400">{timeAgo(l.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
