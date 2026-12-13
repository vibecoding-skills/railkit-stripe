"use client";

import { Loader2, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button } from "@/components/ui/primitives";

export function RepriceButton({
  slug,
  pricedAt,
  liveDate,
  driftPercent,
  missingCurrencies = false,
}: {
  slug: string;
  pricedAt: string | null;
  liveDate: string | null;
  driftPercent: number | null;
  missingCurrencies?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);
  const stale = missingCurrencies || driftPercent === null || driftPercent >= 0.5 || pricedAt !== liveDate;

  async function run() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/projects/${slug}/reprice`, { method: "POST" });
      const data = (await res.json()) as { error?: string; fxDate?: string; archivedPrices?: number };
      if (!res.ok) throw new Error(data.error || "Could not update prices.");
      setMsg({
        tone: "green",
        text: `Prices updated to ECB rates from ${data.fxDate}. ${data.archivedPrices} old Stripe prices archived; existing subscriptions keep working.`,
      });
      router.refresh();
    } catch (err) {
      setMsg({ tone: "red", text: err instanceof Error ? err.message : "Could not update prices." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 border-t border-zinc-100 px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-zinc-600">
          {pricedAt ? <>Priced at rates from <b>{pricedAt}</b>.</> : <>Priced at rates from before Tokentill stored them.</>}{" "}
          {liveDate && driftPercent !== null && (
            <>
              Today&apos;s rates ({liveDate}) differ by up to <b>{driftPercent.toFixed(1)}%</b>.
            </>
          )}
        </p>
        <Button variant={stale ? "primary" : "secondary"} onClick={run} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Update to today&apos;s rates
        </Button>
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
    </div>
  );
}
