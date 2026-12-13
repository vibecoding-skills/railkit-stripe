"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Alert, Button, Card, CardHeader, Input, Label } from "@/components/ui/primitives";
import { AI_MODELS, computeModelRateCard, listPrice, type ModelPrice } from "@/lib/models";
import { AddModel } from "@/components/dashboard/AddModel";

export function PricingForm({
  slug,
  initial,
}: {
  slug: string;
  initial: {
    margin: number;
    models: string[];
    unit: string;
    creditPriceUsd: number;
    modelPrices: Record<string, ModelPrice>;
  };
}) {
  const router = useRouter();
  const [margin, setMargin] = useState(initial.margin);
  const [models, setModels] = useState(initial.models);
  const [unit, setUnit] = useState(initial.unit);
  const [prices, setPrices] = useState<Record<string, ModelPrice>>(() =>
    ({
      ...Object.fromEntries(AI_MODELS.map((m) => [m.id, initial.modelPrices[m.id] ?? listPrice(m.id)!])),
      ...initial.modelPrices,
    })
  );
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);

  const pricesValid = models.every(
    (id) => Number.isFinite(prices[id]?.inputPer1MUsd) && Number.isFinite(prices[id]?.outputPer1MUsd) &&
      prices[id].inputPer1MUsd >= 0 && prices[id].outputPer1MUsd >= 0
  );
  const rates = useMemo(
    () =>
      pricesValid
        ? models.map((id) => computeModelRateCard(id, prices[id], margin, initial.creditPriceUsd))
        : [],
    [models, prices, margin, pricesValid, initial.creditPriceUsd]
  );
  const setPrice = (id: string, key: keyof ModelPrice, v: string) =>
    setPrices((p) => ({ ...p, [id]: { ...p[id], [key]: v === "" ? NaN : Number(v) } }));

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/projects/${slug}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetMarginPercent: margin,
          selectedModelIds: models,
          creditUnitName: unit,
          modelPrices: Object.fromEntries(models.map((id) => [id, prices[id]])),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Couldn't save.");
      setMsg({ tone: "green", text: "Pricing saved. New requests use these rates." });
      router.refresh();
    } catch (err) {
      setMsg({ tone: "red", text: err instanceof Error ? err.message : "Couldn't save." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Usage pricing"
        description={`One credit = $${initial.creditPriceUsd}. Credits charged per request come from your model costs and margin.`}
      />
      <div className="space-y-6 p-5">
        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <div className="flex items-baseline justify-between">
              <Label htmlFor="margin">Target gross margin</Label>
              <span className="text-sm font-semibold tabular-nums text-zinc-900">{margin}%</span>
            </div>
            <input id="margin" type="range" min={30} max={90} value={margin} onChange={(e) => setMargin(Number(e.target.value))} className="mt-3 w-full accent-indigo-600" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="unit">Credit name</Label>
            <Input id="unit" value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={32} />
          </div>
        </div>
        <fieldset>
          <legend className="text-[13px] font-medium text-zinc-800">Models you bill for</legend>
          <p className="text-xs text-zinc-500">Requests for any other model are refused, so you never serve usage you haven&apos;t priced.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {AI_MODELS.map((m) => {
              const on = models.includes(m.id);
              return (
                <label
                  key={m.id}
                  className={`flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-[13px] ${
                    on ? "border-indigo-500 bg-indigo-50 text-indigo-900" : "border-zinc-200 text-zinc-600 hover:border-zinc-300"
                  }`}
                >
                  <input
                    type="checkbox"
                    className="h-3.5 w-3.5 accent-indigo-600"
                    checked={on}
                    onChange={() => setModels((x) => (on ? x.filter((i) => i !== m.id) : [...x, m.id]))}
                  />
                  {m.name}
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="overflow-x-auto rounded-lg border border-zinc-200">
          <table className="w-full min-w-[640px] text-left text-[13px]">
            <thead className="bg-zinc-50 text-zinc-500">
              <tr>
                <th className="px-3 py-2 font-medium">Model</th>
                <th className="px-3 py-2 font-medium">Your cost, input $/1M</th>
                <th className="px-3 py-2 font-medium">Your cost, output $/1M</th>
                <th className="px-3 py-2 text-right font-medium">{unit} / 1K in · out</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 tabular-nums">
              {models.map((id) => {
                const r = rates.find((x) => x.modelId === id);
                return (
                  <tr key={id}>
                    <td className="px-3 py-2 font-medium text-zinc-900">{AI_MODELS.find((m) => m.id === id)?.name ?? id}</td>
                    {(["inputPer1MUsd", "outputPer1MUsd"] as const).map((k) => (
                      <td key={k} className="px-3 py-2">
                        <Input
                          type="number"
                          min={0}
                          step="any"
                          aria-label={`${id} ${k === "inputPer1MUsd" ? "input" : "output"} cost per 1M tokens`}
                          value={Number.isFinite(prices[id]?.[k]) ? prices[id][k] : ""}
                          onChange={(e) => setPrice(id, k, e.target.value)}
                          className="w-28"
                        />
                      </td>
                    ))}
                    <td className="px-3 py-2 text-right">{r ? `${r.creditsPer1KInput} · ${r.creditsPer1KOutput}` : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-5 pb-4">
          <AddModel
            existing={models}
            custom={models.filter((m) => !AI_MODELS.some((x) => x.id === m))}
            onAdd={(id, inp, out) => {
              setPrices((p) => ({ ...p, [id]: { inputPer1MUsd: inp, outputPer1MUsd: out } }));
              setModels((m) => [...m, id]);
            }}
            onRemove={(id) => setModels((m) => m.filter((x) => x !== id))}
          />
        </div>
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        <div className="flex justify-end">
          <Button onClick={save} disabled={busy || models.length === 0 || !pricesValid}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Save pricing
          </Button>
        </div>
      </div>
    </Card>
  );
}
