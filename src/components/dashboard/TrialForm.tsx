"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button, Input, Label } from "@/components/ui/primitives";

export function TrialForm({
  slug,
  unit,
  initial,
}: {
  slug: string;
  unit: string;
  initial: { credits: number; days: number; perDay: number };
}) {
  const router = useRouter();
  const [credits, setCredits] = useState(String(initial.credits));
  const [days, setDays] = useState(String(initial.days));
  const [perDay, setPerDay] = useState(String(initial.perDay));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/projects/${slug}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          trialCredits: Number(credits) || 0,
          trialExpiryDays: Number(days) || 14,
          trialMaxPerDay: Number(perDay) || 0,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not save.");
      setMsg({ tone: "green", text: Number(credits) > 0 ? "Saved. New users get the trial on their first request." : "Saved. Free trial is off." });
      router.refresh();
    } catch (err) {
      setMsg({ tone: "red", text: err instanceof Error ? err.message : "Could not save." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 px-5 py-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <Label htmlFor="trial-credits">Free {unit} per new user</Label>
          <Input id="trial-credits" type="number" min={0} value={credits} onChange={(e) => setCredits(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="trial-days">Expire after (days)</Label>
          <Input id="trial-days" type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="trial-cap">Most trials per day</Label>
          <Input id="trial-cap" type="number" min={0} value={perDay} onChange={(e) => setPerDay(e.target.value)} />
        </div>
      </div>
      <p className="text-xs text-zinc-500">
        Granted the first time your server reports a user (so only users you vouch for), as a Stripe promotional credit
        grant with the same expiry. Trial credits are spent before paid ones; unused ones expire. The daily cap stops
        sign-up farming. 0 free {unit} turns the trial off.
      </p>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <Button variant="secondary" onClick={save} disabled={busy}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        Save free trial
      </Button>
    </div>
  );
}
