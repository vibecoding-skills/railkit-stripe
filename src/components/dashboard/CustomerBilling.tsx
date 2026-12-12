"use client";

import { ExternalLink, FastForward, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Card, CardHeader } from "@/components/ui/primitives";
import type { FinalizedInvoiceSummary } from "@/lib/types";

interface Preview {
  invoicePreview: {
    currency: string;
    total: number;
    amountDue: number;
    lines: Array<{ description: string | null; amount: number; quantity: number | null }>;
  } | null;
  creditBalance: { availableAmount: number; currency: string } | null;
  previewNote?: string;
}

const money = (n: number, currency: string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency }).format(n);

export function CustomerBilling({
  customerId,
  hasSubscription,
  testMode,
  hasTestClock,
  invoice,
  returnPath,
}: {
  customerId: string;
  hasSubscription: boolean;
  testMode: boolean;
  hasTestClock: boolean;
  invoice?: FinalizedInvoiceSummary;
  returnPath: string;
}) {
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(true);
  const [portalBusy, setPortalBusy] = useState(false);
  const [clockBusy, setClockBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "green" | "red" | "indigo"; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/billing/preview?customerId=${encodeURIComponent(customerId)}`);
      if (res.ok) setPreview((await res.json()) as Preview);
    } finally {
      setLoading(false);
    }
  }, [customerId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function openPortal() {
    setPortalBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/billing/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerId, returnPath }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (res.ok && data.url) window.open(data.url, "_blank", "noopener,noreferrer");
      else setMessage({ tone: "red", text: data.error || "Couldn't open the customer portal." });
    } finally {
      setPortalBusy(false);
    }
  }

  async function advance() {
    setClockBusy(true);
    setMessage({ tone: "indigo", text: "Moving this customer's test clock to the next billing date. This takes 30–50 seconds…" });
    try {
      const res = await fetch("/api/billing/advance-clock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerId, days: 30 }),
      });
      const data = (await res.json()) as {
        invoice?: FinalizedInvoiceSummary | null;
        clockStatus?: string;
        error?: string;
      };
      if (!res.ok) {
        setMessage({ tone: "red", text: data.error || "Couldn't advance the test clock." });
      } else if (data.invoice) {
        setMessage({
          tone: "green",
          text: `Invoice ${data.invoice.number ?? data.invoice.id} finalized: ${money(data.invoice.total, data.invoice.currency)} (${data.invoice.status}).`,
        });
      } else {
        setMessage({
          tone: "indigo",
          text: "Stripe is still processing the billing cycle. Refresh in a few seconds to see the invoice.",
        });
      }
      router.refresh();
      void load();
    } catch {
      setMessage({ tone: "red", text: "The request timed out. Refresh to check whether the invoice was created." });
    } finally {
      setClockBusy(false);
    }
  }

  const ip = preview?.invoicePreview;
  return (
    <Card>
      <CardHeader
        title="Billing"
        description="Metered usage is invoiced monthly in Stripe; prepaid credits are applied first."
        action={
          <Button variant="secondary" size="sm" onClick={openPortal} disabled={portalBusy}>
            {portalBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />}
            Customer portal
          </Button>
        }
      />
      <div className="space-y-5 p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-zinc-200 p-4">
            <div className="text-xs text-zinc-500">Next invoice</div>
            {loading ? (
              <div className="mt-2 h-6 w-24 animate-pulse rounded bg-zinc-100" />
            ) : ip ? (
              <>
                <div className="mt-1 text-lg font-semibold tabular-nums text-zinc-900">{money(ip.amountDue, ip.currency)}</div>
                <ul className="mt-2 space-y-1 text-xs text-zinc-500">
                  {ip.lines.map((l, i) => (
                    <li key={i} className="flex justify-between gap-3">
                      <span className="truncate">{l.description ?? "Usage"}</span>
                      <span className="tabular-nums">{money(l.amount, ip.currency)}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <div className="mt-1 text-sm text-zinc-500">{hasSubscription ? "Not available yet" : "No metered subscription"}</div>
            )}
          </div>
          <div className="rounded-lg border border-zinc-200 p-4">
            <div className="text-xs text-zinc-500">Stripe credit balance</div>
            {loading ? (
              <div className="mt-2 h-6 w-24 animate-pulse rounded bg-zinc-100" />
            ) : (
              <div className="mt-1 text-lg font-semibold tabular-nums text-zinc-900">
                {preview?.creditBalance
                  ? money(preview.creditBalance.availableAmount, preview.creditBalance.currency)
                  : "—"}
              </div>
            )}
            <div className="mt-1 text-xs text-zinc-500">Applied to metered invoices</div>
          </div>
        </div>

        {invoice && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-zinc-50 px-4 py-3 text-[13px]">
            <span className="text-zinc-700">
              Latest invoice <strong className="text-zinc-900">{invoice.number ?? invoice.id}</strong> ·{" "}
              {money(invoice.total, invoice.currency)} · {invoice.status}
            </span>
            {invoice.hostedInvoiceUrl && (
              <a href={invoice.hostedInvoiceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-indigo-500">
                View invoice <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            )}
          </div>
        )}

        {message && <Alert tone={message.tone}>{message.text}</Alert>}

        {testMode && hasTestClock && hasSubscription && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-amber-300 bg-amber-50/50 px-4 py-3">
            <div className="text-[13px] text-amber-900">
              <strong>Test mode:</strong> jump this customer to their next billing date to generate a real invoice.
            </div>
            <Button variant="secondary" size="sm" onClick={advance} disabled={clockBusy}>
              {clockBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <FastForward className="h-3.5 w-3.5" aria-hidden="true" />}
              {clockBusy ? "Advancing…" : "Advance to next billing date"}
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}
