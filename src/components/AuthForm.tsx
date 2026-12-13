"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Alert, Button, Input, Label } from "@/components/ui/primitives";

function safeNext(raw: string | null): string {
  return raw && raw.startsWith("/") && !raw.startsWith("//") ? raw : "/dashboard";
}

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const form = new FormData(e.currentTarget);
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(form)),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Something went wrong. Try again.");
        setBusy(false);
        return;
      }
      router.replace(safeNext(params.get("next")));
      router.refresh();
    } catch {
      setError("Couldn't reach Tokentill. Check your connection and try again.");
      setBusy(false);
    }
  }

  const isSignup = mode === "signup";

  async function judgeLogin() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/judge", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Something went wrong. Try again.");
        setBusy(false);
        return;
      }
      router.replace("/dashboard");
      router.refresh();
    } catch {
      setError("Couldn't reach Tokentill. Check your connection and try again.");
      setBusy(false);
    }
  }
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
        {isSignup ? "Create your account" : "Sign in to Tokentill"}
      </h1>
      <p className="mt-1.5 text-sm text-zinc-500">
        {isSignup ? "Start billing for your AI product in a few minutes." : "Welcome back."}
      </p>
      <form onSubmit={onSubmit} className="mt-7 space-y-4" noValidate={false}>
        {isSignup && (
          <div className="space-y-1.5">
            <Label htmlFor="name">Name</Label>
            <Input id="name" name="name" autoComplete="name" required maxLength={80} />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="email">Work email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete={isSignup ? "new-password" : "current-password"}
            minLength={isSignup ? 8 : undefined}
            required
            aria-describedby={isSignup ? "password-hint" : undefined}
          />
          {isSignup && (
            <p id="password-hint" className="text-xs text-zinc-500">
              At least 8 characters.
            </p>
          )}
        </div>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? (isSignup ? "Creating account…" : "Signing in…") : isSignup ? "Create account" : "Sign in"}
        </Button>
      </form>
      {!isSignup && (
        <div className="mt-4">
          <div className="my-4 flex items-center gap-3 text-xs text-zinc-400">
            <span className="h-px flex-1 bg-zinc-200" /> or <span className="h-px flex-1 bg-zinc-200" />
          </div>
          <Button type="button" variant="secondary" size="lg" className="w-full" disabled={busy} onClick={judgeLogin}>
            Judges&apos; login
          </Button>
          <p className="mt-2 text-center text-xs text-zinc-500">
            One click into the shared demo dashboard (Stripe sandbox; deleting is turned off).
          </p>
        </div>
      )}
      <p className="mt-6 text-center text-sm text-zinc-500">
        {isSignup ? "Already have an account? " : "New to Tokentill? "}
        <Link
          href={isSignup ? "/login" : "/signup"}
          className="font-medium text-indigo-600 hover:text-indigo-500"
        >
          {isSignup ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </div>
  );
}
