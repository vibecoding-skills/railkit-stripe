"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button, Input, Label } from "@/components/ui/primitives";

const LOCKED = new Set(["usd", "inr"]);

export function BuyerControlsForm({
  slug,
  priced,
  enabled,
  hourlyCap,
  unit,
}: {
  slug: string;
  priced: string[];
  enabled: string[];
  hourlyCap: number;
  unit: string;
}) {
  const router = useRouter();
  const [on, setOn] = useState<Set<string>>(new Set(enabled));
  const [cap, setCap] = useState(String(hourlyCap || 0));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/projects/${slug}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabledCurrencies: [...on], maxCreditsPerUserPerHour: Number(cap) || 0 }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not save.");
      setMsg({ tone: "green", text: "Saved. Buyers see the change right away." });
      router.refresh();
    } catch (err) {
      setMsg({ tone: "red", text: err instanceof Error ? err.message : "Could not save." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5 px-5 py-4">
      <div>
        <div className="text-[13px] font-medium text-zinc-900">Currencies buyers can pay in</div>
        <p className="text-xs text-zinc-500">
          USD is the fallback and INR is required for buyers in India (RBI), so both stay on.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {priced.map((c) => (
            <label
              key={c}
              className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[13px] uppercase ${
                on.has(c) ? "border-indigo-300 bg-indigo-50 text-indigo-900" : "border-zinc-200 text-zinc-500"
              }`}
            >
              <input
                type="checkbox"
                className="accent-indigo-600"
                checked={on.has(c)}
                disabled={LOCKED.has(c)}
                onChange={(e) =>
                  setOn((s) => {
                    const n = new Set(s);
                    if (e.target.checked) n.add(c);
                    else n.delete(c);
                    return n;
                  })
                }
              />
              {c}
            </label>
          ))}
        </div>
      </div>
      <div className="max-w-xs">
        <Label htmlFor="hourly-cap">Most {unit} one buyer can use per hour</Label>
        <Input id="hourly-cap" type="number" min={0} value={cap} onChange={(e) => setCap(e.target.value)} />
        <p className="mt-1 text-xs text-zinc-500">
          Requests over the limit get HTTP 429 and the buyer is flagged. 0 means no limit.
        </p>
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <Button variant="secondary" onClick={save} disabled={busy}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        Save buyer controls
      </Button>
    </div>
  );
}
