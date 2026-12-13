"use client";

import { CheckCircle2, Eye, EyeOff, Loader2, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CopyButton } from "@/components/ui/CodeBlock";
import { Alert, Button } from "@/components/ui/primitives";

export function SecretKey({ value }: { value: string }) {
  const [shown, setShown] = useState(false);
  const masked = `${value.slice(0, 8)}${"•".repeat(24)}${value.slice(-4)}`;
  return (
    <div className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 py-1.5 pl-3 pr-1.5">
      <code className="min-w-0 flex-1 truncate font-mono text-[13px] text-zinc-800">{shown ? value : masked}</code>
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
        aria-label={shown ? "Hide secret key" : "Reveal secret key"}
      >
        {shown ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        {shown ? "Hide" : "Reveal"}
      </button>
      <CopyButton value={value} />
    </div>
  );
}

/** Re-renders the server page every few seconds until the site connects. */
export function ConnectionWatcher({ connected }: { connected: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (connected) return;
    const id = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(id);
  }, [connected, router]);
  return null;
}

export function CheckInstallButton({ slug, domain }: { slug: string; domain: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<null | "found" | "not_found" | "unreachable" | "error">(null);
  return (
    <div className="space-y-3">
      <Button
        variant="secondary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setResult(null);
          try {
            const res = await fetch(`/api/projects/${slug}/verify`, { method: "POST" });
            const data = (await res.json()) as { result?: "found" | "not_found" | "unreachable" };
            setResult(res.ok && data.result ? data.result : "error");
            router.refresh();
          } catch {
            setResult("error");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
        {busy ? `Checking ${domain}…` : "Check installation"}
      </Button>
      <div aria-live="polite">
        {result === "found" && (
          <Alert tone="green">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Found the Tokentill snippet on {domain}.
            </span>
          </Alert>
        )}
        {result === "not_found" && (
          <Alert tone="amber">
            We loaded {domain} but didn&apos;t find the snippet with <code>data-project=&quot;{slug}&quot;</code>. If your
            site renders it with JavaScript, it will still show as connected once a visitor loads the widget.
          </Alert>
        )}
        {result === "unreachable" && <Alert tone="amber">We couldn&apos;t load {domain} from our servers. Check the URL in Settings.</Alert>}
        {result === "error" && <Alert>Something went wrong. Try again.</Alert>}
      </div>
    </div>
  );
}

export function WidgetPreview({ slug }: { slug: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) return;
    const s = document.createElement("script");
    s.src = "/api/embed.js";
    s.async = true;
    s.setAttribute("data-project", slug);
    s.setAttribute("data-user", "preview_user");
    document.body.appendChild(s);
    return () => {
      s.remove();
      document.getElementById("railkit-root")?.remove();
      delete (window as unknown as { Tokentill?: unknown }).Tokentill;
    };
  }, [on, slug]);
  return (
    <Button variant="secondary" size="sm" onClick={() => setOn((v) => !v)} aria-pressed={on}>
      {on ? "Hide widget preview" : "Preview widget"}
    </Button>
  );
}
