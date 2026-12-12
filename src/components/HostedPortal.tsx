"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  Check,
  ExternalLink,
  Globe,
  KeyRound,
  Loader2,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { computeModelRateCard } from "@/lib/models";
import type { Project, ProjectCustomer, RegionCode } from "@/lib/types";

interface HostedPortalProps {
  project: Project;
  initialUserId?: string;
  initialEmail?: string;
  initialSessionId?: string;
  initialCanceled?: boolean;
}

interface VerifiedReceipt {
  packName: string;
  creditsGrantedNow: number;
  amountPaid?: number;
  currency?: string;
  creditGrantId?: string | null;
  subscriptionId?: string | null;
  customer: ProjectCustomer;
}

function formatTokenCount(tokens: number): string {
  if (tokens >= 1_000_000) {
    return `~${(tokens / 1_000_000).toFixed(1)}M`;
  }
  if (tokens >= 1_000) {
    return `~${Math.round(tokens / 1_000).toLocaleString()}K`;
  }
  return `~${Math.round(tokens).toLocaleString()}`;
}

export default function HostedPortal({
  project,
  initialUserId = "",
  initialEmail = "",
  initialSessionId = "",
  initialCanceled = false,
}: HostedPortalProps) {
  const [region, setRegion] = useState<RegionCode>("US");
  const [userId, setUserId] = useState(initialUserId || "user_123");
  const [email, setEmail] = useState(initialEmail || "");
  const [balance, setBalance] = useState<{
    remainingCredits: number;
    creditsGranted: number;
    creditsUsed: number;
  } | null>(null);
  const [checkingOutPackId, setCheckingOutPackId] = useState<string | null>(
    null
  );
  const [verifying, setVerifying] = useState(Boolean(initialSessionId));
  const [receipt, setReceipt] = useState<VerifiedReceipt | null>(null);
  const [error, setError] = useState<string | null>(
    initialCanceled ? "Checkout was canceled. You can try again anytime." : null
  );
  const [copiedKey, setCopiedKey] = useState(false);

  const primaryRateCards = useMemo(
    () =>
      project.selectedModelIds
        .slice(0, 2)
        .map((id) =>
          computeModelRateCard(
            id,
            project.targetMarginPercent,
            project.creditPriceUsd
          )
        ),
    [project.selectedModelIds, project.targetMarginPercent, project.creditPriceUsd]
  );

  const fetchBalance = useCallback(
    async (uid: string) => {
      if (!uid.trim()) return;
      try {
        const res = await fetch(
          `/api/v1/balance?projectSlug=${encodeURIComponent(
            project.slug
          )}&userId=${encodeURIComponent(uid.trim())}`
        );
        if (res.ok) {
          const data = (await res.json()) as {
            remainingCredits: number;
            creditsGranted: number;
            creditsUsed: number;
          };
          setBalance(data);
        }
      } catch {
        // Ignore transient balance fetch error
      }
    },
    [project.slug]
  );

  useEffect(() => {
    fetchBalance(userId);
  }, [fetchBalance, userId]);

  useEffect(() => {
    if (!initialSessionId) return;
    let active = true;
    (async () => {
      setVerifying(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/checkout/verify?session_id=${encodeURIComponent(
            initialSessionId
          )}`
        );
        const data = await res.json();
        if (!active) return;
        if (res.ok && data.verified) {
          setReceipt(data as VerifiedReceipt);
          if (data.customer?.externalUserId) {
            setUserId(data.customer.externalUserId);
            setEmail(data.customer.email || "");
            setBalance({
              remainingCredits: Math.max(
                0,
                data.customer.creditsGranted - data.customer.creditsUsed
              ),
              creditsGranted: data.customer.creditsGranted,
              creditsUsed: data.customer.creditsUsed,
            });
          }
        } else {
          setError(data.error || data.message || "Could not verify payment.");
        }
      } catch {
        if (active) setError("Failed to verify Stripe Checkout session.");
      } finally {
        if (active) setVerifying(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [initialSessionId]);

  async function handleCheckout(packId: string) {
    setError(null);
    setCheckingOutPackId(packId);
    try {
      const res = await fetch("/api/v1/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectSlug: project.slug,
          packId,
          region,
          userId: userId.trim() || "user_123",
          email: email.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.url) {
        setError(data.error || "Failed to start Stripe Checkout.");
        setCheckingOutPackId(null);
        return;
      }
      window.location.href = data.url;
    } catch {
      setError("Network error launching Stripe Checkout.");
      setCheckingOutPackId(null);
    }
  }

  function formatPackPrice(pack: Project["packs"][number]) {
    if (region === "EU") {
      return { main: `€${pack.priceEur.toFixed(2)}`, sub: "EUR · EU Export" };
    }
    if (region === "IN") {
      const discounted = Math.round(
        pack.priceInr * (1 - project.geoPppDiscountPercent / 100)
      );
      return {
        main: `₹${discounted.toLocaleString("en-IN")}`,
        sub: `INR · ${project.geoPppDiscountPercent}% Geo-PPP applied (was ₹${pack.priceInr.toLocaleString("en-IN")})`,
      };
    }
    const usdFormatted = Number.isInteger(pack.priceUsd)
      ? pack.priceUsd.toFixed(0)
      : pack.priceUsd.toFixed(2);
    return { main: `$${usdFormatted}`, sub: "USD · US Export" };
  }

  function copyLicense(key: string) {
    navigator.clipboard.writeText(key);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 1800);
  }

  return (
    <div className="min-h-screen rk-ambient-bg text-slate-100">
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
        {/* Branded Header */}
        <header className="flex flex-col gap-5 border-b border-slate-800/80 pb-8 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={project.faviconUrl}
              alt={project.name}
              className="h-12 w-12 rounded-xl border border-slate-700/80 bg-slate-900 p-1.5"
            />
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-2xl font-semibold tracking-tight text-white">
                  {project.name}
                </h1>
                <a
                  href={project.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-slate-800 bg-slate-900/80 px-2.5 py-0.5 text-xs text-slate-400 transition hover:border-slate-700 hover:text-slate-200"
                >
                  {project.domain}
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <p className="mt-1 max-w-xl text-sm text-slate-400">
                {project.description}
              </p>
            </div>
          </div>

          {/* Region / Currency Selector */}
          <div className="inline-flex items-center rounded-xl border border-slate-800 bg-slate-900/90 p-1">
            {(
              [
                { code: "US", label: "US · USD" },
                { code: "EU", label: "EU · EUR" },
                {
                  code: "IN",
                  label: `IN · INR (-${project.geoPppDiscountPercent}%)`,
                },
              ] as Array<{ code: RegionCode; label: string }>
            ).map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => setRegion(opt.code)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  region === opt.code
                    ? "bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-500/40"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </header>

        {/* Verifying Spinner */}
        {verifying && (
          <div className="mt-6 flex items-center gap-3 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-3 text-sm text-indigo-200">
            <Loader2 className="h-4 w-4 animate-spin" />
            Verifying Stripe payment and issuing {project.creditUnitName}...
          </div>
        )}

        {/* Error Banner */}
        {error && (
          <div className="mt-6 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {error}
          </div>
        )}

        {/* Verified Payment Receipt */}
        {receipt && (
          <div className="mt-6 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-6 rk-animate-in">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-400" />
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Payment Verified — +{receipt.creditsGrantedNow.toLocaleString()}{" "}
                    {project.creditUnitName} Credited
                  </h2>
                  <p className="mt-1 text-sm text-emerald-200/80">
                    {receipt.packName} pack fulfilled for{" "}
                    <span className="font-mono text-emerald-100">
                      {receipt.customer.externalUserId}
                    </span>
                    {receipt.amountPaid !== undefined && receipt.currency
                      ? ` · Paid ${receipt.currency} ${receipt.amountPaid.toFixed(2)}`
                      : ""}
                  </p>
                </div>
              </div>
              <div className="rounded-xl border border-emerald-500/30 bg-slate-950/60 px-4 py-2.5 text-right">
                <div className="text-[11px] uppercase tracking-wider text-emerald-300/80">
                  Active Balance
                </div>
                <div className="font-mono text-xl font-bold text-white tabular-nums">
                  {Math.max(
                    0,
                    receipt.customer.creditsGranted -
                      receipt.customer.creditsUsed
                  ).toLocaleString()}{" "}
                  <span className="text-xs font-normal text-emerald-300">
                    {project.creditUnitName}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-emerald-500/20 pt-4 text-xs">
              <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-1.5">
                <KeyRound className="h-3.5 w-3.5 text-indigo-400" />
                <span className="text-slate-400">License Key:</span>
                <code className="font-mono text-slate-100">
                  {receipt.customer.licenseKey}
                </code>
                <button
                  type="button"
                  onClick={() => copyLicense(receipt.customer.licenseKey)}
                  className="ml-1 text-slate-400 hover:text-white"
                  title="Copy license key"
                >
                  {copiedKey ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
              {receipt.creditGrantId && (
                <span className="rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-1.5 font-mono text-slate-300">
                  Grant: {receipt.creditGrantId}
                </span>
              )}
              {receipt.subscriptionId && (
                <span className="rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-1.5 font-mono text-slate-300">
                  Metered Sub: {receipt.subscriptionId}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Account Identity & Live Balance Bar */}
        <section className="mt-8 rounded-2xl border border-slate-800/90 rk-surface p-5">
          <div className="grid gap-4 md:grid-cols-3 md:items-end">
            <div>
              <label className="block text-xs font-medium text-slate-400">
                User ID (for API metering)
              </label>
              <input
                type="text"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="user_123"
                className="mt-1.5 w-full rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 font-mono text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400">
                Billing Email (optional)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={`you@${project.domain}`}
                className="mt-1.5 w-full rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-2.5">
              <div>
                <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Current Balance
                </div>
                <div className="mt-0.5 font-mono text-lg font-semibold text-white tabular-nums">
                  {balance ? balance.remainingCredits.toLocaleString() : "0"}{" "}
                  <span className="text-xs font-normal text-indigo-300">
                    {project.creditUnitName}
                  </span>
                </div>
              </div>
              <Zap className="h-5 w-5 text-indigo-400" />
            </div>
          </div>
        </section>

        {/* 3 Credit Packs Grid */}
        <section className="mt-8">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
              Select a {project.creditUnitName} Pack
            </h2>
            <span className="text-xs text-slate-400">
              1,000 {project.creditUnitName} = $
              {(project.creditPriceUsd * 1000).toFixed(2)} USD
            </span>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {project.packs.map((pack, idx) => {
              const price = formatPackPrice(pack);
              const isPopular = idx === 1;
              const isLoading = checkingOutPackId === pack.id;

              return (
                <div
                  key={pack.id}
                  className={`relative flex flex-col justify-between rounded-2xl border p-6 transition ${
                    isPopular
                      ? "border-indigo-500/60 bg-gradient-to-b from-indigo-950/40 to-slate-950/90 shadow-lg shadow-indigo-950/30"
                      : "border-slate-800/90 rk-surface hover:border-slate-700"
                  }`}
                >
                  {isPopular && (
                    <span className="absolute -top-3 right-5 inline-flex items-center gap-1 rounded-full bg-indigo-500 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                      <Sparkles className="h-3 w-3" />
                      Most Popular
                    </span>
                  )}

                  <div>
                    <div className="text-sm font-semibold text-white">
                      {pack.name}
                    </div>
                    <div className="mt-3 flex items-baseline gap-1.5">
                      <span className="font-mono text-3xl font-bold tracking-tight text-white tabular-nums">
                        {price.main}
                      </span>
                      <span className="text-xs text-slate-400">one-time</span>
                    </div>
                    <div className="mt-1 text-xs text-slate-400">
                      {price.sub}
                    </div>

                    <div className="mt-5 rounded-xl border border-slate-800/80 bg-slate-950/60 px-3.5 py-2.5">
                      <div className="font-mono text-base font-semibold text-indigo-300 tabular-nums">
                        {pack.credits.toLocaleString()} {project.creditUnitName}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        Instant Stripe Credit Grant + Metered API Access
                      </div>
                    </div>

                    {/* Transparent Token Breakdown */}
                    <div className="mt-5 space-y-2 border-t border-slate-800/70 pt-4">
                      <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                        What this buys
                      </div>
                      {primaryRateCards.map((rc) => {
                        const inputTokens =
                          rc.creditsPer1KInput > 0
                            ? (pack.credits / rc.creditsPer1KInput) * 1000
                            : 0;
                        const outputTokens =
                          rc.creditsPer1KOutput > 0
                            ? (pack.credits / rc.creditsPer1KOutput) * 1000
                            : 0;
                        return (
                          <div
                            key={rc.modelId}
                            className="text-xs text-slate-300"
                          >
                            <span className="font-medium text-white">
                              {formatTokenCount(inputTokens)}
                            </span>{" "}
                            in /{" "}
                            <span className="font-medium text-white">
                              {formatTokenCount(outputTokens)}
                            </span>{" "}
                            out{" "}
                            <span className="text-slate-400">
                              ({rc.modelName})
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={checkingOutPackId !== null}
                    onClick={() => handleCheckout(pack.id)}
                    className={`mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:opacity-60 ${
                      isPopular
                        ? "bg-indigo-500 text-white hover:bg-indigo-400"
                        : "bg-slate-800 text-white hover:bg-slate-700"
                    }`}
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Redirecting to Stripe...
                      </>
                    ) : (
                      <>
                        Pay with Stripe
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Compliance & Footer */}
        <footer className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-slate-800/70 pt-6 text-xs text-slate-500 sm:flex-row">
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5 text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              Export-Compliant Global Checkout
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-400">
              <Globe className="h-3.5 w-3.5 text-indigo-400" />
              USD · EUR · INR (Geo-PPP)
            </span>
          </div>
          <div>
            Powered by{" "}
            <a
              href="/"
              className="font-medium text-slate-300 hover:text-white"
            >
              RailKit
            </a>{" "}
            · Payments processed by Stripe
          </div>
        </footer>
      </div>
    </div>
  );
}
