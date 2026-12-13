"use client";

import { Loader2, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button } from "@/components/ui/primitives";

type Price = { inputPer1MUsd: number; outputPer1MUsd: number } | null;
type Change = { modelId: string; before: Price; after: Price; changed: boolean };

export function SyncPricesButton({ slug, syncedAt }: { slug: string; syncedAt: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [changes, setChanges] = useState<Change[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${slug}/sync-prices`, { method: "POST" });
      const data = (await res.json()) as { changes?: Change[]; error?: string };
      if (!res.ok) throw new Error(data.error || "Could not sync prices.");
      setChanges(data.changes ?? []);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sync prices.");
    } finally {
      setBusy(false);
    }
  }

  const f = (p: Price) => (p ? `$${p.inputPer1MUsd} / $${p.outputPer1MUsd}` : "—");
  return (
    <div className="space-y-3 px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-zinc-600">
          Keep your model costs in line with OpenAI, Google and Anthropic list prices.{" "}
          {syncedAt
            ? `Last synced ${new Date(syncedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}.`
            : "Never synced."}
        </p>
        <Button variant="secondary" onClick={run} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
          Sync to current list prices
        </Button>
      </div>
      {error && <Alert>{error}</Alert>}
      {changes && (
        <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 text-[13px]">
          {changes.map((c) => (
            <li key={c.modelId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <span className="font-medium text-zinc-900">{c.modelId}</span>
              <span className="tabular-nums text-zinc-600">
                {c.after ? (c.changed ? `${f(c.before)} → ${f(c.after)}` : `${f(c.after)} (unchanged)`) : "Not listed, kept your price"}
              </span>
            </li>
          ))}
          <li className="px-3 py-2 text-xs text-zinc-500">Input / output, USD per 1M tokens. Source: OpenRouter model catalog.</li>
        </ul>
      )}
    </div>
  );
}
