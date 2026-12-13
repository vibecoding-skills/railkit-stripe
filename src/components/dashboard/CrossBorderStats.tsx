import { Card, CardHeader } from "@/components/ui/primitives";
import type { ProjectCustomer, UsageLog } from "@/lib/types";

const LEGACY_REGION: Record<string, string> = { US: "US", EU: "EU", IN: "IN" };
const usd = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n < 100 ? 2 : 0 }).format(n);

function countryOf(c: ProjectCustomer): string {
  return (c.country || LEGACY_REGION[c.region] || c.region || "").toUpperCase() || "??";
}

function flag(code: string): string {
  if (!/^[A-Z]{2}$/.test(code) || code === "EU") return code === "EU" ? "🇪🇺" : "🌐";
  return String.fromCodePoint(...[...code].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

function countryName(code: string): string {
  if (code === "EU") return "Europe";
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

function Bars({ rows }: { rows: Array<{ key: string; label: string; value: number; sub: string }> }) {
  const max = Math.max(...rows.map((r) => r.value), 0.0001);
  return (
    <ul className="space-y-2.5 px-5 py-4">
      {rows.map((r) => (
        <li key={r.key} className="text-[13px]">
          <div className="flex items-baseline justify-between gap-3">
            <span className="truncate text-zinc-800">{r.label}</span>
            <span className="shrink-0 tabular-nums text-zinc-900">
              {usd(r.value)} <span className="text-xs text-zinc-400">{r.sub}</span>
            </span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-zinc-100">
            <div className="h-1.5 rounded-full bg-indigo-500" style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Revenue by country and currency, international share, daily usage and auto top-up. */
export function CrossBorderStats({ customers, logs }: { customers: ProjectCustomer[]; logs: UsageLog[] }) {
  const paying = customers.filter((c) => c.totalPaidUsd > 0);
  const total = paying.reduce((a, c) => a + c.totalPaidUsd, 0);
  const intl = paying.filter((c) => countryOf(c) !== "IN").reduce((a, c) => a + c.totalPaidUsd, 0);
  const countries = new Set(paying.map(countryOf));
  const currencies = new Set(paying.map((c) => c.currency.toLowerCase()));

  const group = (key: (c: ProjectCustomer) => string) => {
    const m = new Map<string, { value: number; buyers: number }>();
    for (const c of paying) {
      const k = key(c);
      const e = m.get(k) ?? { value: 0, buyers: 0 };
      e.value += c.totalPaidUsd;
      e.buyers += 1;
      m.set(k, e);
    }
    return [...m.entries()].sort((a, b) => b[1].value - a[1].value).slice(0, 8);
  };
  const byCountry = group(countryOf).map(([k, v]) => ({
    key: k,
    label: `${flag(k)} ${countryName(k)}`,
    value: v.value,
    sub: `${v.buyers} buyer${v.buyers === 1 ? "" : "s"}`,
  }));
  const byCurrency = group((c) => c.currency.toLowerCase()).map(([k, v]) => ({
    key: k,
    label: k.toUpperCase(),
    value: v.value,
    sub: `${v.buyers} buyer${v.buyers === 1 ? "" : "s"}`,
  }));

  // Last 14 days of metered usage: billed vs. model cost.
  const days: Array<{ day: string; billed: number; cost: number }> = [];
  const today = new Date();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - i);
    days.push({ day: d.toISOString().slice(0, 10), billed: 0, cost: 0 });
  }
  const idx = new Map(days.map((d, i) => [d.day, i]));
  for (const l of logs) {
    if (l.status !== "metered") continue;
    const i = idx.get(l.createdAt.slice(0, 10));
    if (i === undefined) continue;
    days[i].billed += l.billedUsd;
    days[i].cost += l.providerCostUsd;
  }
  const peak = Math.max(...days.map((d) => d.billed), 0.0001);

  const autoOn = customers.filter((c) => c.autoTopUp?.enabled).length;
  const autoCharges = customers.reduce((a, c) => a + (c.autoTopUp?.count ?? 0), 0);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <div className="text-[13px] text-zinc-500">From outside India</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-zinc-900">
            {total > 0 ? `${Math.round((intl / total) * 100)}%` : "—"}
          </div>
          <p className="mt-1 text-xs text-zinc-500">{usd(intl)} of {usd(total)} in credit sales</p>
        </Card>
        <Card className="p-5">
          <div className="text-[13px] text-zinc-500">Countries</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-zinc-900">{countries.size}</div>
          <p className="mt-1 text-xs text-zinc-500">with at least one paying buyer</p>
        </Card>
        <Card className="p-5">
          <div className="text-[13px] text-zinc-500">Currencies collected</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-zinc-900">{currencies.size}</div>
          <p className="mt-1 text-xs text-zinc-500">{[...currencies].map((c) => c.toUpperCase()).join(" · ") || "No sales yet"}</p>
        </Card>
        <Card className="p-5">
          <div className="text-[13px] text-zinc-500">Auto top-up</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-zinc-900">{autoOn}</div>
          <p className="mt-1 text-xs text-zinc-500">
            buyers opted in · {autoCharges} automatic charge{autoCharges === 1 ? "" : "s"}
          </p>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Revenue by country" description="Credit sales in USD equivalent, by the buyer's country." />
          {byCountry.length ? <Bars rows={byCountry} /> : <p className="px-5 py-8 text-center text-sm text-zinc-500">No sales yet.</p>}
        </Card>
        <Card>
          <CardHeader title="Revenue by currency" description="What buyers paid in, converted to USD at ECB rates." />
          {byCurrency.length ? <Bars rows={byCurrency} /> : <p className="px-5 py-8 text-center text-sm text-zinc-500">No sales yet.</p>}
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Usage, last 14 days"
          description="What your users were billed each day; the darker part is what the models cost you."
        />
        <div className="px-5 pb-4 pt-2">
          <div className="flex h-36 items-end gap-1.5" role="img" aria-label="Daily billed usage and model cost for the last 14 days">
            {days.map((d) => (
              <div key={d.day} className="group relative flex h-full flex-1 flex-col justify-end" title={`${d.day}: billed ${usd(d.billed)}, cost ${usd(d.cost)}`}>
                <div className="relative w-full rounded-t bg-indigo-200" style={{ height: `${(d.billed / peak) * 100}%`, minHeight: d.billed > 0 ? 3 : 0 }}>
                  <div className="absolute bottom-0 w-full rounded-t bg-indigo-600" style={{ height: d.billed > 0 ? `${(d.cost / d.billed) * 100}%` : 0 }} />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] text-zinc-400">
            <span>{days[0].day.slice(5)}</span>
            <span className="flex gap-3">
              <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-indigo-200" />Billed</span>
              <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-indigo-600" />Model cost</span>
            </span>
            <span>Today</span>
          </div>
        </div>
      </Card>
    </div>
  );
}
