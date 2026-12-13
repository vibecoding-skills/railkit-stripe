import { PricingForm } from "@/components/dashboard/PricingForm";
import { Card, CardHeader } from "@/components/ui/primitives";
import { RepriceButton } from "@/components/dashboard/RepriceButton";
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
  const inr = (n: number) => Math.round(n * (1 - p.geoPppDiscountPercent / 100));
  return (
    <div className="space-y-6">
      <PricingForm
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
          description={`What users pay. Prices live in Stripe; India gets ${p.geoPppDiscountPercent}% off automatically.${
            p.fx ? ` Converted at ${p.fx.source} from ${p.fx.date}.` : ""
          }`}
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-[13px]">
            <thead className="border-b border-zinc-200 text-zinc-500">
              <tr>
                <th className="px-5 py-2.5 font-medium">Pack</th>
                <th className="px-3 py-2.5 text-right font-medium">{p.creditUnitName}</th>
                <th className="px-3 py-2.5 text-right font-medium">USD</th>
                <th className="px-3 py-2.5 text-right font-medium">EUR</th>
                <th className="px-5 py-2.5 text-right font-medium">INR (after discount)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 tabular-nums">
              {p.packs.map((k) => (
                <tr key={k.id}>
                  <td className="px-5 py-2.5 font-medium text-zinc-900">{k.name}</td>
                  <td className="px-3 py-2.5 text-right">{k.credits.toLocaleString()}</td>
                  <td className="px-3 py-2.5 text-right">${k.priceUsd}</td>
                  <td className="px-3 py-2.5 text-right">€{k.priceEur.toFixed(2)}</td>
                  <td className="px-5 py-2.5 text-right">₹{inr(k.priceInr).toLocaleString("en-IN")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <RepriceButton
          slug={slug}
          pricedAt={p.fx?.date ?? null}
          liveDate={live?.date ?? null}
          driftPercent={drift}
        />
      </Card>
    </div>
  );
}
