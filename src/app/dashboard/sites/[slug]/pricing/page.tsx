import { PricingForm } from "@/components/dashboard/PricingForm";
import { Card, CardHeader } from "@/components/ui/primitives";
import { RepriceButton } from "@/components/dashboard/RepriceButton";
import { RegionalPricingForm } from "@/components/dashboard/RegionalPricingForm";
import { offeredCurrencies, packAmount, projectCurrencies, projectRegions } from "@/lib/pricing";
import { BuyerControlsForm } from "@/components/dashboard/BuyerControlsForm";
import { TrialForm } from "@/components/dashboard/TrialForm";
import { PlansForm } from "@/components/dashboard/PlansForm";
import { SyncPricesButton } from "@/components/dashboard/SyncPricesButton";
import { loadSite } from "@/lib/dashboardData";
import { getUsdRates, projectRates } from "@/lib/fx";
import { fxDriftPercent } from "@/lib/reprice";

export default async function PricingPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { site } = await loadSite(slug);
  const p = site.project;
  const live = await getUsdRates().catch(() => null);
  let drift: number | null = null;
  try {
    if (live) drift = fxDriftPercent(projectRates(p), live.rates);
  } catch {
    drift = null;
  }
  const currencies = projectCurrencies(p);
  const fmt = (n: number | null, c: string) => {
    if (n == null) return "—";
    try {
      return new Intl.NumberFormat(c === "inr" ? "en-IN" : "en-US", { style: "currency", currency: c.toUpperCase() }).format(n);
    } catch {
      return `${n} ${c.toUpperCase()}`;
    }
  };
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Model costs"
          description="What each model costs you. Tokentill prices every request from these at your margin."
        />
        <SyncPricesButton slug={slug} syncedAt={p.modelPricesSyncedAt ?? null} />
      </Card>
      <PricingForm
        key={p.modelPricesSyncedAt ?? "initial"}
        slug={slug}
        initial={{
          margin: p.targetMarginPercent,
          models: p.selectedModelIds,
          unit: p.creditUnitName,
          creditPriceUsd: p.creditPriceUsd,
          modelPrices: p.modelPrices ?? {},
        }}
      />
      <Card>
        <CardHeader
          title="Credit packs"
          description={`List prices in every currency buyers can pay in. Prices live in Stripe.${
            p.fx ? ` Converted at ${p.fx.source} from ${p.fx.date}.` : ""
          }`}
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[13px]">
            <thead className="border-b border-zinc-200 text-zinc-500">
              <tr>
                <th className="px-5 py-2.5 font-medium">Pack</th>
                <th className="px-3 py-2.5 text-right font-medium">{p.creditUnitName}</th>
                {currencies.map((c) => (
                  <th key={c} className="px-3 py-2.5 text-right font-medium uppercase">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 tabular-nums">
              {p.packs.map((k) => (
                <tr key={k.id}>
                  <td className="px-5 py-2.5 font-medium text-zinc-900">{k.name}</td>
                  <td className="px-3 py-2.5 text-right">{k.credits.toLocaleString()}</td>
                  {currencies.map((c) => (
                    <td key={c} className="px-3 py-2.5 text-right">
                      {fmt(packAmount(k, c), c)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {currencies.length < 11 && (
          <p className="border-t border-zinc-100 px-5 py-3 text-xs text-amber-700">
            This website was priced before Tokentill added JPY, AUD, CAD, SGD, CHF, BRL and MXN. Update to today&apos;s
            rates to add them.
          </p>
        )}
        <RepriceButton
          slug={slug}
          pricedAt={p.fx?.date ?? null}
          liveDate={live?.date ?? null}
          driftPercent={drift}
          missingCurrencies={currencies.length < 11}
        />
      </Card>
      <Card>
        <CardHeader
          title="Monthly plans"
          description="Subscriptions that include credits every month, billed by Stripe in the buyer's currency."
        />
        <PlansForm
          slug={slug}
          unit={p.creditUnitName}
          plans={(p.plans ?? []).map((pl) => ({
            id: pl.id,
            name: pl.name,
            priceUsd: pl.priceUsd,
            monthlyCredits: pl.monthlyCredits,
            stripePriceId: pl.stripePriceId,
            active: pl.active,
            subscribers: site.customerList.filter((c) => c.plan?.planId === pl.id && c.plan.status === "active").length,
          }))}
        />
      </Card>
      <Card>
        <CardHeader
          title="Free trial"
          description="Let new users try your AI before paying. Credits are real Stripe promotional credit grants that expire."
        />
        <TrialForm
          slug={slug}
          unit={p.creditUnitName}
          initial={{ credits: p.trialCredits ?? 0, days: p.trialExpiryDays ?? 14, perDay: p.trialMaxPerDay ?? 100 }}
        />
      </Card>
      <Card>
        <CardHeader
          title="Buyer controls"
          description="Which currencies buyers see, and a per-buyer usage limit against runaway or scripted usage."
        />
        <BuyerControlsForm
          slug={slug}
          priced={currencies}
          enabled={offeredCurrencies(p)}
          hourlyCap={p.maxCreditsPerUserPerHour ?? 0}
          unit={p.creditUnitName}
        />
      </Card>
      <Card>
        <CardHeader
          title="Regional pricing"
          description="Purchasing-power discounts, applied automatically at checkout with a Stripe promotion code for buyers in these countries."
        />
        <RegionalPricingForm slug={slug} regions={projectRegions(p).map(({ id, name, countries, percentOff }) => ({ id, name, countries, percentOff }))} />
      </Card>
    </div>
  );
}
