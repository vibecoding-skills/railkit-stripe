import { ExternalLink } from "lucide-react";
import { Badge, Card, CardHeader } from "@/components/ui/primitives";
import { loadSite } from "@/lib/dashboardData";
import { getStripeAccountStatus, stripeDashboardUrl } from "@/lib/stripe";

function Row({ label, id, href }: { label: string; id: string; href?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
      <div className="min-w-0">
        <div className="text-[13px] text-zinc-500">{label}</div>
        <code className="block truncate font-mono text-[13px] text-zinc-900">{id}</code>
      </div>
      {href && (
        <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[13px] font-medium text-indigo-600 hover:text-indigo-500">
          Open in Stripe <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      )}
    </div>
  );
}

export default async function StripePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { site } = await loadSite(slug);
  const s = site.project.stripe;
  const account = await getStripeAccountStatus();
  const live = account.livemode;
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Stripe account"
          action={account.connected ? <Badge tone="green">Connected</Badge> : <Badge tone="red">Not connected</Badge>}
        />
        <div className="grid gap-4 px-5 py-4 text-[13px] sm:grid-cols-3">
          <div>
            <div className="text-zinc-500">Account</div>
            <div className="font-medium text-zinc-900">{account.displayName ?? "—"}</div>
            <code className="font-mono text-xs text-zinc-500">{account.accountId ?? ""}</code>
          </div>
          <div>
            <div className="text-zinc-500">Mode</div>
            <div className="font-medium text-zinc-900">{live ? "Live" : "Test mode (sandbox)"}</div>
          </div>
          <div>
            <div className="text-zinc-500">Default currency</div>
            <div className="font-medium uppercase text-zinc-900">{account.defaultCurrency ?? "—"}</div>
          </div>
        </div>
      </Card>
      <Card>
        <CardHeader title="Billing objects" description="Created in Stripe when this website was added." />
        <div className="divide-y divide-zinc-100">
          <Row label="Billing meter" id={s.meterId} href={s.dashboardLinks.meter} />
          <Row label="Meter event name" id={s.meterEventName} />
          <Row label="Product" id={s.productId} href={s.dashboardLinks.product} />
          <Row label="Metered usage price" id={s.meteredPriceId} href={stripeDashboardUrl(`/prices/${s.meteredPriceId}`, live)} />
          {site.project.packs.map((k) =>
            k.stripePriceId ? (
              <Row key={k.id} label={`${k.name} pack price`} id={k.stripePriceId} href={stripeDashboardUrl(`/prices/${k.stripePriceId}`, live)} />
            ) : null
          )}
          <Row label={`India discount (${site.project.geoPppDiscountPercent}% off)`} id={`${s.promoCode} · ${s.promoCodeId}`} href={s.dashboardLinks.coupon} />
        </div>
      </Card>
    </div>
  );
}
