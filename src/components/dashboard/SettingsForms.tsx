"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button, Card, CardHeader, Input, Label } from "@/components/ui/primitives";

export function GeneralSettings({ slug, name, description }: { slug: string; name: string; description: string }) {
  const router = useRouter();
  const [n, setN] = useState(name);
  const [d, setD] = useState(description);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);
  return (
    <Card>
      <CardHeader title="General" />
      <form
        className="space-y-4 p-5"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setMsg(null);
          const res = await fetch(`/api/projects/${slug}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: n, description: d }),
          });
          setBusy(false);
          if (res.ok) {
            setMsg({ tone: "green", text: "Saved." });
            router.refresh();
          } else setMsg({ tone: "red", text: "Couldn't save. Try again." });
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="s-name">Website name</Label>
          <Input id="s-name" value={n} onChange={(e) => setN(e.target.value)} maxLength={60} required />
          <p className="text-xs text-zinc-500">Shown to your users on the checkout page and in the widget.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="s-desc">Description</Label>
          <Input id="s-desc" value={d} onChange={(e) => setD(e.target.value)} maxLength={200} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="s-slug">Website slug</Label>
          <Input id="s-slug" value={slug} readOnly disabled />
        </div>
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        <div className="flex justify-end">
          <Button type="submit" disabled={busy || (n === name && d === description)}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Save
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function DeleteSite({ slug, name }: { slug: string; name: string }) {
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Card className="border-red-200">
      <CardHeader
        title="Delete website"
        description={`Removes ${name} and its customers from Tokentill. The widget and API stop working immediately. Objects already created in Stripe are kept.`}
      />
      <div className="space-y-3 p-5">
        <Label htmlFor="confirm">
          Type <code className="font-mono">{slug}</code> to confirm
        </Label>
        <Input id="confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end">
          <Button
            variant="danger"
            disabled={confirm !== slug || busy}
            onClick={async () => {
              setBusy(true);
              const res = await fetch(`/api/projects/${slug}`, { method: "DELETE" });
              if (res.ok) window.location.assign("/dashboard");
              else {
                setBusy(false);
                setError("Couldn't delete this website.");
              }
            }}
          >
            Delete website
          </Button>
        </div>
      </div>
    </Card>
  );
}
