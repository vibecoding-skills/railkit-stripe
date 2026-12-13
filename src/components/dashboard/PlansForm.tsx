"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Badge, Button, Input, Label } from "@/components/ui/primitives";

type PlanRow = {
  id: string;
  name: string;
  priceUsd: number;
  monthlyCredits: number;
  stripePriceId: string;
  active: boolean;
  subscribers: number;
};

export function PlansForm({ slug, unit, plans }: { slug: string; unit: string; plans: PlanRow[] }) {
  const router = useRouter();
  const [name, setName] = useState("Pro");
  const [price, setPrice] = useState("29");
  const [credits, setCredits] = useState("40000");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);

  async function create() {
    setBusy("create");
    setMsg(null);
    try {
      const res = await fetch(`/api/projects/${slug}/plans`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, priceUsd: Number(price), monthlyCredits: Number(credits) }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not create the plan.");
      setMsg({ tone: "green", text: `${name} created in Stripe as a monthly price in every currency you offer.` });
      router.refresh();
    } catch (err) {
      setMsg({ tone: "red", text: err instanceof Error ? err.message : "Could not create the plan." });
    } finally {
      setBusy(null);
    }
  }

  async function archive(id: string) {
    setBusy(id);
    await fetch(`/api/projects/${slug}/plans?planId=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});
    setBusy(null);
    router.refresh();
  }

  const perCredit = Number(price) > 0 && Number(credits) > 0 ? (Number(price) / Number(credits)) * 1000 : null;
  return (
    <div>
      {plans.length > 0 && (
        <ul className="divide-y divide-zinc-100">
          {plans.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-[13px]">
              <span>
                <span className="font-medium text-zinc-900">{p.name}</span>{" "}
                <span className="text-zinc-600">
                  ${p.priceUsd}/month · {p.monthlyCredits.toLocaleString()} {unit} · {p.subscribers} subscriber
                  {p.subscribers === 1 ? "" : "s"}
                </span>
              </span>
              <span className="flex items-center gap-2">
                {p.active ? <Badge tone="green">Active</Badge> : <Badge tone="neutral">Archived</Badge>}
                {p.active && (
                  <Button variant="ghost" size="sm" onClick={() => archive(p.id)} disabled={!!busy}>
                    Archive
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-3 border-t border-zinc-100 px-5 py-4">
        <div className="grid gap-3 sm:grid-cols-[1.2fr_1fr_1fr_auto] sm:items-end">
          <div>
            <Label htmlFor="plan-name">Plan name</Label>
            <Input id="plan-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="plan-price">USD per month</Label>
            <Input id="plan-price" type="number" min={1} value={price} onChange={(e) => setPrice(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="plan-credits">{unit} included</Label>
            <Input id="plan-credits" type="number" min={1} value={credits} onChange={(e) => setCredits(e.target.value)} />
          </div>
          <Button onClick={create} disabled={!!busy || !name.trim()}>
            {busy === "create" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            Create plan
          </Button>
        </div>
        <p className="text-xs text-zinc-500">
          {perCredit !== null ? `$${perCredit.toFixed(3)} per 1,000 ${unit}. ` : ""}
          Included credits arrive with each paid invoice and expire at the end of the month. Buyers outside India pay in
          their currency; regional discounts apply.
        </p>
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      </div>
    </div>
  );
}
