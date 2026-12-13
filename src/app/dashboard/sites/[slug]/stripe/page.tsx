import { ExternalLink } from "lucide-react";
import { Badge, Card, CardHeader } from "@/components/ui/primitives";
import { loadSite } from "@/lib/dashboardData";
import { StripeKeyForm } from "@/components/dashboard/StripeKeyForm";
import { getStripeAccountStatus, stripeDashboardUrl } from "@/lib/stripe";

const RADAR_RULE = "Review if ::railkit_country:: != :card_country: and ::railkit_discount_percent:: > 0";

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
  const conn = site.project.stripeConnection;
  const platform = conn ? null : await getStripeAccountStatus();
  const account = conn
    ? {
        connected: true,
        displayName: conn.accountName,
        accountId: conn.accountId,
        livemode: conn.livemode,
        defaultCurrency: conn.country ?? null,
      }
    : platform!;
  const live = account.livemode;
  const hasCustomers = site.customerList.length > 0;
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Stripe account"
          description={
            conn
              ? `Your own account (${conn.keyType} key ending ${conn.keyLast4}${conn.webhookEndpointId ? ", webhook registered" : ""}). Payments settle to you.`
              : "Tokentill's test account. Connect your own below so payments settle to you."
          }
          action={
            conn ? <Badge tone="green">Your account</Badge> : account.connected ? <Badge tone="amber">Tokentill test account</Badge> : <Badge tone="red">Not connected</Badge>
          }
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
            <div className="text-zinc-500">{conn ? "Country" : "Default currency"}</div>
            <div className="font-medium uppercase text-zinc-900">{account.defaultCurrency ?? "—"}</div>
          </div>
        </div>
      </Card>
      {conn && (
        <Card>
          <CardHeader title="Replace key" description="Rotate the key Tokentill uses for your account, for example after rolling it in Stripe." />
          <StripeKeyForm slug={slug} rotate />
        </Card>
      )}
      {!conn && (
        <Card>
          <CardHeader
            title="Use your own Stripe account"
            description="Bring a secret or restricted key; Tokentill sets everything up in your account."
          />
          <StripeKeyForm
            slug={slug}
            disabledReason={
              hasCustomers
                ? "This website already has customers in Tokentill's test account, so it stays there. Add a new website and choose “My own Stripe account” to use yours."
                : undefined
            }
          />
        </Card>
      )}
      <Card>
        <CardHeader
          title="Stop regional-discount abuse at payment time"
          description="Every Tokentill payment carries the buyer's claimed country and discount as metadata. Add this rule in Stripe Radar (Radar for Fraud Teams) to review payments where the card's country doesn't match."
        />
        <div className="flex items-center justify-between gap-3 px-5 py-4">
          <code className="block overflow-x-auto whitespace-nowrap rounded-md bg-zinc-50 px-3 py-2 font-mono text-[12px] text-zinc-800">
            {RADAR_RULE}
          </code>
          <a
            href={stripeDashboardUrl("/radar/rules", live)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium text-indigo-600 hover:text-indigo-500"
          >
            Open Radar rules <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>
        <p className="border-t border-zinc-100 px-5 py-3 text-xs text-zinc-500">
          Tokentill also checks every purchase itself and flags the buyer when neither the card nor the billing address
          matches the discounted country, or when one card pays for several accounts.
        </p>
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
