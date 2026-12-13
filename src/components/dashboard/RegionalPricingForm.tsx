"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button } from "@/components/ui/primitives";

export function RegionalPricingForm({
  slug,
  regions,
}: {
  slug: string;
  regions: Array<{ id: string; name: string; countries: string[]; percentOff: number }>;
}) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(regions.map((r) => [r.id, String(r.percentOff)]))
  );
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);
  const valid = Object.values(values).every((v) => v !== "" && Number(v) >= 0 && Number(v) <= 70);

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/projects/${slug}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          regionalPricing: Object.entries(values).map(([id, v]) => ({ id, percentOff: Number(v) })),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not save.");
      setMsg({ tone: "green", text: "Saved. New Stripe coupons are created on the next purchase from each region." });
      router.refresh();
    } catch (err) {
      setMsg({ tone: "red", text: err instanceof Error ? err.message : "Could not save." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="divide-y divide-zinc-100">
        {regions.map((r) => (
          <div key={r.id} className="flex items-center justify-between gap-4 px-5 py-2.5">
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-zinc-900">{r.name}</div>
              <div className="truncate text-xs text-zinc-500">{r.countries.join(" · ")}</div>
            </div>
            <label className="flex shrink-0 items-center gap-1.5 text-[13px] text-zinc-600">
              <input
                type="number"
                min={0}
                max={70}
                aria-label={`${r.name} discount percent`}
                value={values[r.id]}
                onChange={(e) => setValues((v) => ({ ...v, [r.id]: e.target.value }))}
                className="w-16 rounded-md border border-zinc-300 px-2 py-1 text-right tabular-nums"
              />
              % off
            </label>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-zinc-100 px-5 py-3">
        <p className="text-xs text-zinc-500">0 turns a region off. Buyers elsewhere pay the list price.</p>
        <Button onClick={save} disabled={busy || !valid} variant="secondary">
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          Save discounts
        </Button>
      </div>
      {msg && (
        <div className="px-5 pb-4">
          <Alert tone={msg.tone}>{msg.text}</Alert>
        </div>
      )}
    </div>
  );
}
