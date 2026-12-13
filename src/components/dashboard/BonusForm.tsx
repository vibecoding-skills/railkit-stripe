"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button, Input, Label } from "@/components/ui/primitives";

export function BonusForm({ customerId, unit }: { customerId: string; unit: string }) {
  const router = useRouter();
  const [credits, setCredits] = useState("1000");
  const [days, setDays] = useState("30");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);

  async function give() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/billing/bonus", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerId, credits: Number(credits), days: Number(days), note }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not add credits.");
      setMsg({ tone: "green", text: `Added ${Number(credits).toLocaleString()} ${unit}, expiring in ${days} days.` });
      router.refresh();
    } catch (err) {
      setMsg({ tone: "red", text: err instanceof Error ? err.message : "Could not add credits." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 border-t border-zinc-100 px-5 py-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_2fr_auto] sm:items-end">
        <div>
          <Label htmlFor="bonus-credits">{unit}</Label>
          <Input id="bonus-credits" type="number" min={1} value={credits} onChange={(e) => setCredits(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="bonus-days">Expire in (days)</Label>
          <Input id="bonus-days" type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="bonus-note">Reason (optional)</Label>
          <Input id="bonus-note" placeholder="Support goodwill, referral…" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <Button variant="secondary" onClick={give} disabled={busy || !(Number(credits) > 0)}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          Give bonus credits
        </Button>
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
    </div>
  );
}
