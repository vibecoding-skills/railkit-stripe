"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button, Input, Label } from "@/components/ui/primitives";

export function StripeKeyForm({
  slug,
  disabledReason,
  rotate = false,
}: {
  slug: string;
  disabledReason?: string;
  rotate?: boolean;
}) {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "green" | "red" | "amber"; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/projects/${slug}/stripe-account`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stripeKey: key, rotate }),
      });
      const data = (await res.json()) as { error?: string; webhookNote?: string | null; rotated?: boolean };
      if (!res.ok) throw new Error(data.error || "Could not connect that account.");
      setKey("");
      if (data.rotated) {
        setMsg({ tone: "green", text: "Key replaced. You can now expire the old key in Stripe." });
        router.refresh();
        return;
      }
      setMsg(
        data.webhookNote
          ? { tone: "amber", text: `Connected. ${data.webhookNote}` }
          : { tone: "green", text: "Connected. Meter, prices, coupon and webhook were created in your account." }
      );
      router.refresh();
    } catch (err) {
      setMsg({ tone: "red", text: err instanceof Error ? err.message : "Could not connect that account." });
    } finally {
      setBusy(false);
    }
  }

  const guide = (
    <a href="/docs/connect-stripe" target="_blank" className="font-medium text-indigo-600 hover:text-indigo-500">
      Step-by-step guide
    </a>
  );
  if (disabledReason)
    return (
      <p className="px-5 py-4 text-[13px] text-zinc-500">
        {disabledReason} {guide}.
      </p>
    );

  return (
    <form onSubmit={submit} className="space-y-3 px-5 py-4">
      <div>
        <Label htmlFor="own-stripe-key">Stripe secret or restricted key</Label>
        <Input
          id="own-stripe-key"
          type="password"
          autoComplete="off"
          placeholder="sk_test_… or rk_test_…"
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
        <p className="mt-1.5 text-xs text-zinc-500">
          {rotate
            ? "Paste a new key from the same Stripe account. Nothing else changes."
            : "Stored encrypted and never shown again. Tokentill recreates this website's meter, prices and coupon in your account and registers a webhook there."}{" "}
          {guide} for creating the account and a restricted key.
        </p>
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <Button type="submit" disabled={busy || !key.trim()}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {rotate ? "Replace key" : "Use my Stripe account"}
      </Button>
    </form>
  );
}
