"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CopyButton } from "@/components/ui/CodeBlock";
import { Alert, Badge, Button, Input, Label } from "@/components/ui/primitives";

type Delivery = { id: string; type: string; at: string; ok: boolean; status?: number; error?: string };

export function OwnerWebhookForm({
  slug,
  current,
}: {
  slug: string;
  current: { url: string; deliveries: Delivery[] } | null;
}) {
  const router = useRouter();
  const [url, setUrl] = useState(current?.url ?? "");
  const [secret, setSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "test" | "remove" | null>(null);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);

  async function call(kind: "save" | "test" | "remove") {
    setBusy(kind);
    setMsg(null);
    try {
      const res = await fetch(`/api/projects/${slug}/webhook`, {
        method: kind === "remove" ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
        body: kind === "remove" ? undefined : JSON.stringify(kind === "test" ? { test: true } : { url }),
      });
      const data = (await res.json()) as {
        error?: string;
        secret?: string;
        result?: { delivered: boolean; status?: number; error?: string } | null;
      };
      if (!res.ok) throw new Error(data.error || "Request failed.");
      if (kind === "save") {
        setSecret(data.secret ?? null);
        setMsg({ tone: "green", text: "Saved. Copy the signing secret now; it isn't shown again." });
      } else if (kind === "test") {
        const r = data.result;
        setMsg(
          r?.delivered
            ? { tone: "green", text: `Delivered (HTTP ${r.status}).` }
            : { tone: "red", text: `Not delivered: ${r?.error ?? `HTTP ${r?.status}`}.` }
        );
      } else {
        setUrl("");
        setMsg({ tone: "green", text: "Webhook removed." });
      }
      router.refresh();
    } catch (err) {
      setMsg({ tone: "red", text: err instanceof Error ? err.message : "Request failed." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4 px-5 py-4">
      <div>
        <Label htmlFor="owner-webhook">Endpoint URL</Label>
        <div className="flex gap-2">
          <Input
            id="owner-webhook"
            type="url"
            placeholder="https://yourapp.com/webhooks/railkit"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <Button onClick={() => call("save")} disabled={!!busy || !url.trim()}>
            {busy === "save" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {current ? "Replace" : "Save"}
          </Button>
        </div>
        <p className="mt-1.5 text-xs text-zinc-500">
          Events: credits.purchased, balance.low, topup.succeeded, topup.failed, buyer.flagged, trial.started. Each
          request is signed: <code className="font-mono">Tokentill-Signature: t=…,v1=HMAC-SHA256(secret, "t.body")</code>.
        </p>
      </div>
      {secret && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
          <code className="truncate font-mono text-[12px] text-amber-900">{secret}</code>
          <CopyButton value={secret} />
        </div>
      )}
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {current && (
        <>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => call("test")} disabled={!!busy}>
              {busy === "test" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Send test event
            </Button>
            <Button variant="ghost" onClick={() => call("remove")} disabled={!!busy}>
              Remove
            </Button>
          </div>
          <div>
            <div className="mb-1 text-[13px] font-medium text-zinc-900">Recent deliveries</div>
            {current.deliveries.length === 0 ? (
              <p className="text-[13px] text-zinc-500">None yet.</p>
            ) : (
              <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 text-[13px]">
                {current.deliveries.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="font-mono text-zinc-800">{d.type}</span>
                    <span className="flex items-center gap-2 text-xs text-zinc-500">
                      {new Date(d.at).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}
                      {d.ok ? <Badge tone="green">{d.status}</Badge> : <Badge tone="red">{d.status ?? "failed"}</Badge>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}
