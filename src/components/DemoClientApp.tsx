"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  CreditCard,
  Flame,
  Gauge,
  Globe,
  KeyRound,
  Laptop,
  Loader2,
  Lock,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Zap,
} from "lucide-react";
import { TopNav } from "./TopNav";
import type {
  CustomerRecord,
  LicenseKey,
  RailKitState,
  RegionCode,
  StripeAccountStatus,
} from "@/lib/types";

interface StatusResponse {
  stripe: StripeAccountStatus;
  state: RailKitState;
}

interface GatekeeperRunResult {
  actionLabel: string;
  output: string;
  tokensOut: number;
  creditsConsumed: number;
  remainingCredits: number;
  latencyMs: number;
  revenueUsd: number;
  shadowCogsUsd: number;
  marginPercent: number;
  stripeMeterEventId: string;
  timestamp: string;
}

export function DemoClientApp() {
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [region, setRegion] = useState<RegionCode>("US");
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(
    null
  );

  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [topupLoading, setTopupLoading] = useState(false);
  const [verifyingSession, setVerifyingSession] = useState(false);
  const [notice, setNotice] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);

  // Interactive AI Workspace state
  const [prompt, setPrompt] = useState(
    "Localize our 4-minute product keynote into Spanish, German, and Japanese with studio lip-sync."
  );
  const [runningAction, setRunningAction] = useState<string | null>(null);
  const [runs, setRuns] = useState<GatekeeperRunResult[]>([]);

  // HTTP 402 Drop-in Top-Up Modal
  const [paywall402, setPaywall402] = useState<{
    creditsNeeded: number;
    remainingCredits: number;
    latencyMs: number;
  } | null>(null);

  // License activation tester
  const [deviceResult, setDeviceResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/status", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as StatusResponse;
      setStatus(data);
      if (data.state.customers.length > 0 && !selectedCustomerId) {
        setSelectedCustomerId(data.state.customers[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedCustomerId]);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  // Auto-verify Stripe Checkout redirect (?session_id=...)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get("session_id");
    if (!sessionId) return;

    (async () => {
      setVerifyingSession(true);
      setNotice({
        type: "info",
        text: "Verifying your Stripe payment, issuing Credit Grant & unlocking workspace…",
      });
      try {
        const res = await fetch(
          `/api/checkout/verify?session_id=${encodeURIComponent(sessionId)}`
        );
        const data = (await res.json()) as {
          verified?: boolean;
          mode?: "initial" | "topup";
          customer?: CustomerRecord;
          license?: LicenseKey | null;
          error?: string;
        };
        if (res.ok && data.verified) {
          if (data.customer?.id) {
            setSelectedCustomerId(data.customer.id);
          }
          setPaywall402(null);
          setNotice({
            type: "success",
            text:
              data.mode === "topup"
                ? `Top-up complete! Your Stripe Credit Grant is live (${data.customer?.creditsBalance.toLocaleString()} credits available).`
                : `Welcome! Checkout verified — License Key ${
                    data.license?.key.slice(0, 16) || ""
                  }… and ${data.customer?.creditsBalance.toLocaleString()} prepaid credits are ready.`,
          });
          await fetchStatus();
        } else {
          setNotice({
            type: "error",
            text: data.error || "Could not verify Stripe Checkout Session.",
          });
        }
      } catch {
        setNotice({
          type: "error",
          text: "Network error while verifying checkout session.",
        });
      } finally {
        setVerifyingSession(false);
        window.history.replaceState({}, "", "/demo-app");
      }
    })();
  }, [fetchStatus]);

  const workspace = status?.state.workspace ?? null;
  const customers = status?.state.customers ?? [];
  const activeCustomer =
    customers.find((c) => c.id === selectedCustomerId) ?? customers[0] ?? null;
  const activeLicense = activeCustomer
    ? status?.state.licenses.find(
        (l) =>
          l.id === activeCustomer.licenseKeyId ||
          l.customerId === activeCustomer.id
      ) ?? null
    : null;

  const handleCheckout = async (mode: "initial" | "topup") => {
    if (mode === "topup") setTopupLoading(true);
    else setCheckoutLoading(true);
    setNotice(null);

    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          region,
          mode,
          customerId: activeCustomer?.id,
          returnPath: "/demo-app",
        }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || "Failed to launch Stripe Checkout");
      }
      window.location.href = data.url;
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Checkout failed",
      });
      setCheckoutLoading(false);
      setTopupLoading(false);
    }
  };

  const handleRunTask = async (
    action: "standard" | "burst" | "heavy_reasoning"
  ) => {
    if (!activeCustomer) return;
    setRunningAction(action);
    setNotice(null);

    try {
      const res = await fetch("/api/gatekeeper/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: activeCustomer.id,
          action,
          prompt,
        }),
      });
      const data = (await res.json()) as {
        blocked?: boolean;
        reason?: string;
        creditsNeeded?: number;
        remainingCredits?: number;
        latencyMs?: number;
        actionLabel?: string;
        output?: string;
        tokensOut?: number;
        creditsConsumed?: number;
        revenueUsd?: number;
        shadowCogsUsd?: number;
        marginPercent?: number;
        stripeMeterEventId?: string;
      };

      if (res.status === 402) {
        setPaywall402({
          creditsNeeded: data.creditsNeeded || 25,
          remainingCredits: data.remainingCredits || 0,
          latencyMs: data.latencyMs || 1.2,
        });
        await fetchStatus();
        return;
      }

      if (res.status === 403) {
        setNotice({
          type: "error",
          text: `HTTP 403 Forbidden (${data.latencyMs}ms) — Your license key has been revoked by the founder.`,
        });
        await fetchStatus();
        return;
      }

      if (res.ok && data.output) {
        setRuns((prev) => [
          {
            actionLabel: data.actionLabel || action,
            output: data.output!,
            tokensOut: data.tokensOut || 0,
            creditsConsumed: data.creditsConsumed || 0,
            remainingCredits: data.remainingCredits || 0,
            latencyMs: data.latencyMs || 1.5,
            revenueUsd: data.revenueUsd || 0,
            shadowCogsUsd: data.shadowCogsUsd || 0,
            marginPercent: data.marginPercent || 0,
            stripeMeterEventId: data.stripeMeterEventId || "",
            timestamp: new Date().toLocaleTimeString(),
          },
          ...prev,
        ]);
        await fetchStatus();
      }
    } catch {
      setNotice({ type: "error", text: "Failed to run AI task." });
    } finally {
      setRunningAction(null);
    }
  };

  const handleActivateDevice = async (deviceLabel: string) => {
    if (!activeLicense) return;
    setDeviceResult(null);
    try {
      const res = await fetch("/api/licenses/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: activeLicense.key, deviceLabel }),
      });
      const data = (await res.json()) as { valid?: boolean; reason?: string };
      setDeviceResult({
        ok: Boolean(data.valid),
        message: data.valid
          ? `Activated "${deviceLabel}" — seat verified.`
          : `Blocked "${deviceLabel}" — ${data.reason || "Seat cap reached"}`,
      });
      await fetchStatus();
    } catch {
      setDeviceResult({ ok: false, message: "Activation request failed." });
    }
  };

  const copyLicense = async () => {
    if (!activeLicense) return;
    try {
      await navigator.clipboard.writeText(activeLicense.key);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 1800);
    } catch {
      // ignore
    }
  };

  const pricingDisplay = workspace
    ? region === "US"
      ? {
          price: `$${workspace.blueprint.starterPackUsd}`,
          originalPrice: null as string | null,
          currency: "USD",
          badge: "US Export-Safe · RBI / FEMA Non-IN Address Verified",
          promo: null as string | null,
          savingsBadge: null as string | null,
        }
      : region === "EU"
      ? {
          price: `€${workspace.blueprint.starterPackEur}`,
          originalPrice: null as string | null,
          currency: "EUR",
          badge: "EU Export-Safe · Berlin DE Billing Address Verified",
          promo: null as string | null,
          savingsBadge: null as string | null,
        }
      : {
          price: `₹${Math.round(
            workspace.blueprint.starterPackInr *
              (1 - workspace.blueprint.geoPppDiscountPercent / 100)
          ).toLocaleString()}`,
          originalPrice: `₹${workspace.blueprint.starterPackInr.toLocaleString()}`,
          currency: "INR",
          badge: `India Geo-PPP · ${workspace.blueprint.geoPppDiscountPercent}% OFF Auto-Applied at Checkout`,
          promo: workspace.stripe.promoCode,
          savingsBadge: `${workspace.blueprint.geoPppDiscountPercent}% PPP`,
        }
    : null;

  // Fuel gauge math
  const creditPercent =
    activeCustomer && activeCustomer.creditsGrantedTotal > 0
      ? Math.min(
          100,
          Math.round(
            (activeCustomer.creditsBalance /
              activeCustomer.creditsGrantedTotal) *
              100
          )
        )
      : 0;

  const fuelBarColor =
    !activeCustomer || activeCustomer.creditsBalance <= 50
      ? "bg-gradient-to-r from-rose-600 to-rose-400"
      : creditPercent < 35
      ? "bg-gradient-to-r from-amber-500 to-yellow-400"
      : "bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400";

  return (
    <div className="rk-demo-ambient-bg min-h-screen">
      <TopNav
        stripeStatus={status?.stripe ?? null}
        productName={workspace?.blueprint.productName ?? null}
      />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-7 sm:px-6">
        {/* Notice Banner */}
        {(notice || verifyingSession) && (
          <div
            className={`rk-animate-in flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm backdrop-blur-md ${
              notice?.type === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                : notice?.type === "error"
                ? "border-rose-500/30 bg-rose-500/10 text-rose-200"
                : "border-indigo-500/30 bg-indigo-500/10 text-indigo-200"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {verifyingSession ? (
                <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
              ) : notice?.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-rose-400" />
              )}
              <span>{notice?.text || "Verifying Stripe Checkout…"}</span>
            </div>
            {!verifyingSession && (
              <button
                onClick={() => setNotice(null)}
                className="rounded-md px-2 py-0.5 text-xs opacity-70 transition hover:bg-white/10 hover:opacity-100"
              >
                Dismiss
              </button>
            )}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
            Loading live client SaaS workspace…
          </div>
        ) : !workspace ? (
          <div className="rk-surface mx-auto max-w-xl space-y-4 rounded-2xl border border-white/[0.08] p-10 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/15 ring-1 ring-inset ring-indigo-400/25">
              <Sparkles className="h-6 w-6 text-indigo-300" />
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-white">
              No AI SaaS Product Provisioned Yet
            </h1>
            <p className="text-sm text-slate-400">
              Head to the RailKit Founder Dashboard to design pricing with AI
              and provision your Stripe Sandbox objects in 1 click. This
              storefront dynamically brands itself from your live workspace.
            </p>
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:from-indigo-500 hover:to-violet-500"
            >
              Open Founder Dashboard
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        ) : (
          <>
            {/* Distinct Funded AI Startup Hero & Pricing Section */}
            <section className="rk-hero-grid relative overflow-hidden rounded-3xl border border-white/[0.09] bg-gradient-to-br from-[#0e1a24] via-[#0b111d] to-[#111024] p-6 shadow-2xl shadow-black/60 sm:p-8">
              {/* Top glowing hairline */}
              <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/60 to-transparent" />

              <div className="flex flex-wrap items-start justify-between gap-6">
                <div className="max-w-2xl space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300">
                      <span className="relative flex h-2 w-2">
                        <span className="rk-live-ring absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
                        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                      </span>
                      Live AI Production Storefront
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[10px] text-slate-300">
                      <Cpu className="h-3 w-3 text-cyan-300" />
                      {workspace.blueprint.modelStack}
                    </span>
                  </div>

                  <h1 className="bg-gradient-to-r from-white via-slate-100 to-emerald-200 bg-clip-text text-3xl font-bold tracking-tight text-transparent sm:text-4xl">
                    {workspace.blueprint.productName}
                  </h1>
                  <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
                    <span className="font-medium text-white">
                      {workspace.blueprint.tagline}
                    </span>{" "}
                    — {workspace.blueprint.description}
                  </p>
                </div>

                {/* Animated Region Currency Toggle */}
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    <Globe className="h-3.5 w-3.5 text-cyan-400" />
                    Buyer Region &amp; Currency
                  </div>
                  <div className="inline-flex rounded-xl border border-white/10 bg-[#06080e]/90 p-1 shadow-inner">
                    {(
                      [
                        { code: "US", label: "US · USD" },
                        { code: "EU", label: "EU · EUR" },
                        { code: "IN", label: "India · INR 40% PPP" },
                      ] as const
                    ).map((r) => (
                      <button
                        key={r.code}
                        onClick={() => setRegion(r.code)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all duration-200 ${
                          region === r.code
                            ? "bg-gradient-to-r from-emerald-600 to-teal-500 text-white shadow-md shadow-emerald-900/50 ring-1 ring-inset ring-white/20"
                            : "text-slate-400 hover:text-slate-100"
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Sleek SaaS Pricing Cards */}
              {pricingDisplay && (
                <div className="mt-7 grid grid-cols-1 gap-4 lg:grid-cols-12">
                  {/* Featured Starter Pack Card */}
                  <div className="relative overflow-hidden rounded-2xl border border-emerald-500/35 bg-[#070b14]/90 p-5 shadow-xl shadow-emerald-950/30 lg:col-span-7">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                            Pro Starter Pack
                          </span>
                          {pricingDisplay.savingsBadge && (
                            <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-cyan-300 ring-1 ring-inset ring-cyan-400/30">
                              {pricingDisplay.savingsBadge}
                            </span>
                          )}
                        </div>
                        <div className="flex items-baseline gap-2.5">
                          <span className="font-mono text-3xl font-bold tracking-tight text-white tabular-nums">
                            {pricingDisplay.price}
                          </span>
                          {pricingDisplay.originalPrice && (
                            <span className="font-mono text-sm text-slate-500 line-through tabular-nums">
                              {pricingDisplay.originalPrice}
                            </span>
                          )}
                          <span className="font-mono text-xs font-medium text-slate-400">
                            {pricingDisplay.currency} · one-time + metered
                          </span>
                        </div>
                        <p className="text-xs text-slate-400">
                          Includes{" "}
                          <strong className="font-mono text-white tabular-nums">
                            {workspace.blueprint.includedCredits.toLocaleString()}
                          </strong>{" "}
                          {workspace.blueprint.unitLabel} via Stripe Credit
                          Grant + instant cryptographic license key.
                        </p>
                      </div>

                      {pricingDisplay.promo && (
                        <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1.5 text-right">
                          <div className="text-[10px] uppercase tracking-wider text-cyan-300/80">
                            Auto Promo
                          </div>
                          <div className="font-mono text-xs font-semibold text-cyan-200">
                            {pricingDisplay.promo}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Trust / Export-Compliance Badge + Checkout CTA */}
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-4">
                      <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/[0.08] px-3 py-1 text-[11px] font-medium text-emerald-300">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                        <span>{pricingDisplay.badge}</span>
                      </div>

                      <button
                        onClick={() => void handleCheckout("initial")}
                        disabled={checkoutLoading}
                        className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-600/30 ring-1 ring-inset ring-white/20 transition hover:from-emerald-500 hover:to-teal-400 disabled:opacity-50"
                      >
                        {checkoutLoading ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <CreditCard className="h-4 w-4" />
                        )}
                        Buy Starter Pack on Stripe ({pricingDisplay.currency})
                      </button>
                    </div>
                  </div>

                  {/* Metered Scale & Protection Card */}
                  <div className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#070b14]/75 p-5 lg:col-span-5">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                          Pay-As-You-Scale Metering
                        </span>
                        <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 font-mono text-[10px] font-medium text-indigo-300 ring-1 ring-inset ring-indigo-400/25">
                          Stripe Billing
                        </span>
                      </div>
                      <ul className="space-y-2 text-xs text-slate-300">
                        <li className="flex items-center gap-2">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          <span>
                            Sub-cent metered overage at{" "}
                            <strong className="font-mono text-white">
                              $0.0{workspace.blueprint.meteredRateCentsPerCredit}
                              /cr
                            </strong>
                          </span>
                        </li>
                        <li className="flex items-center gap-2">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          <span>
                            Instant{" "}
                            <strong className="font-mono text-white">
                              $10 USD
                            </strong>{" "}
                            top-up (+
                            {workspace.blueprint.topupCredits.toLocaleString()}{" "}
                            {workspace.blueprint.unitLabel})
                          </span>
                        </li>
                        <li className="flex items-center gap-2">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          <span>
                            &lt;5ms HTTP 402 Circuit Breaker prevents runaway
                            spend
                          </span>
                        </li>
                      </ul>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-white/[0.07] pt-3 text-[11px] text-slate-400">
                      <span>2-Device License Seat Cap</span>
                      <span className="font-mono text-emerald-300">
                        Powered by RailKit
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Interactive AI Workspace (Unlocked after Checkout) */}
            {activeCustomer ? (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Left: Credit Wallet Fuel Gauge + License Key & Device Activator */}
                <div className="space-y-4 lg:col-span-4">
                  {/* Live Credit Balance Fuel Gauge Card */}
                  <div className="rk-surface space-y-4 rounded-2xl border border-white/[0.08] p-5">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                        <Gauge className="h-4 w-4 text-emerald-400" />
                        Live Credit Fuel Gauge
                      </span>
                      <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 font-mono text-[10px] font-medium text-indigo-300 ring-1 ring-inset ring-indigo-400/25">
                        {activeCustomer.region} ·{" "}
                        {activeCustomer.currency.toUpperCase()}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-2">
                      <div>
                        <span
                          className={`font-mono text-3xl font-bold tracking-tight tabular-nums ${
                            activeCustomer.creditsBalance <= 25
                              ? "text-rose-400"
                              : creditPercent < 35
                              ? "text-amber-300"
                              : "text-white"
                          }`}
                        >
                          {activeCustomer.creditsBalance.toLocaleString()}
                        </span>
                        <span className="ml-2 text-xs text-slate-400">
                          {workspace.blueprint.unitLabel}
                        </span>
                      </div>
                      <button
                        onClick={() => void handleCheckout("topup")}
                        disabled={topupLoading}
                        className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50"
                      >
                        {topupLoading ? "Opening…" : "+ Top Up $10"}
                      </button>
                    </div>

                    {/* Fuel Gauge Progress Bar */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
                        <span className="text-slate-400">Remaining</span>
                        <span
                          className={
                            activeCustomer.creditsBalance <= 50
                              ? "font-semibold text-rose-400"
                              : "text-emerald-300"
                          }
                        >
                          {creditPercent}%
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.06] p-0.5 ring-1 ring-inset ring-white/[0.06]">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ease-out ${fuelBarColor}`}
                          style={{ width: `${creditPercent}%` }}
                        />
                      </div>
                      <div className="flex justify-between font-mono text-[11px] text-slate-500 tabular-nums">
                        <span>
                          Used:{" "}
                          {activeCustomer.creditsUsedTotal.toLocaleString()}
                        </span>
                        <span>
                          Granted:{" "}
                          {activeCustomer.creditsGrantedTotal.toLocaleString()}
                        </span>
                      </div>
                    </div>

                    {customers.length > 1 && (
                      <div className="border-t border-white/[0.07] pt-3">
                        <label className="text-[11px] text-slate-400">
                          Switch Demo Buyer Session
                        </label>
                        <select
                          value={activeCustomer.id}
                          onChange={(e) =>
                            setSelectedCustomerId(e.target.value)
                          }
                          className="mt-1 w-full rounded-xl border border-white/10 bg-[#06080e] px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500"
                        >
                          {customers.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} ({c.region} · {c.creditsBalance} cr)
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {/* License Key & Device Seat Cap Tester */}
                  {activeLicense && (
                    <div className="rk-surface space-y-3 rounded-2xl border border-white/[0.08] p-5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                          <KeyRound className="h-4 w-4 text-emerald-400" />
                          Your RailKit License Key
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                            activeLicense.status === "active"
                              ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-inset ring-emerald-500/25"
                              : "bg-rose-500/20 text-rose-300 ring-1 ring-inset ring-rose-500/30"
                          }`}
                        >
                          {activeLicense.status}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#06080e] px-3 py-2">
                        <code className="truncate font-mono text-xs text-emerald-300">
                          {activeLicense.key}
                        </code>
                        <button
                          onClick={() => void copyLicense()}
                          className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium transition ${
                            copiedKey
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "text-slate-400 hover:bg-white/10 hover:text-white"
                          }`}
                        >
                          {copiedKey ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-400" />
                              Copied
                            </>
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span>Active Device Seats</span>
                        <span className="font-mono font-semibold text-white tabular-nums">
                          {activeLicense.devices.length}/
                          {activeLicense.maxDevices}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5">
                        {["MacBook Pro", "CI Runner", "Device #3"].map(
                          (dev) => (
                            <button
                              key={dev}
                              onClick={() => void handleActivateDevice(dev)}
                              className="flex flex-col items-center gap-1 rounded-xl border border-white/[0.08] bg-white/[0.02] p-2 text-[10px] font-medium text-slate-300 transition hover:border-indigo-400/50 hover:bg-indigo-500/10 hover:text-white"
                            >
                              <Laptop className="h-3.5 w-3.5 text-indigo-400" />
                              <span>{dev}</span>
                            </button>
                          )
                        )}
                      </div>

                      {deviceResult && (
                        <div
                          className={`rk-animate-in rounded-xl px-3 py-2 text-[11px] ${
                            deviceResult.ok
                              ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                              : "border border-rose-500/30 bg-rose-500/10 text-rose-200"
                          }`}
                        >
                          {deviceResult.message}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Right: Interactive AI Inference Console */}
                <div className="space-y-4 lg:col-span-8">
                  <div className="rk-surface space-y-4 rounded-2xl border border-white/[0.08] p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/15 ring-1 ring-inset ring-indigo-400/25">
                          <Cpu className="h-4 w-4 text-indigo-300" />
                        </div>
                        <div>
                          <h2 className="text-base font-semibold tracking-tight text-white">
                            {workspace.blueprint.productName} Interactive Studio
                          </h2>
                          <p className="text-[11px] text-slate-400">
                            Protected by RailKit &lt;5ms Gatekeeper + live
                            Stripe Billing Meter
                          </p>
                        </div>
                      </div>
                      <span className="rounded-lg border border-white/[0.08] bg-[#06080e] px-2.5 py-1 font-mono text-[11px] text-slate-300">
                        {workspace.blueprint.modelStack}
                      </span>
                    </div>

                    <textarea
                      rows={2}
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      className="w-full rounded-xl border border-white/[0.08] bg-[#06080e] px-3.5 py-2.5 text-sm text-white outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                      placeholder="Enter your AI task prompt…"
                    />

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      <button
                        onClick={() => void handleRunTask("standard")}
                        disabled={runningAction !== null}
                        className="flex items-center justify-between rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 py-3 text-left text-xs font-semibold text-white shadow-lg shadow-indigo-600/25 ring-1 ring-inset ring-white/15 transition hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50"
                      >
                        <div>
                          <div>Standard AI Task</div>
                          <div className="font-mono text-[11px] font-normal text-indigo-200">
                            25 credits · ~$0.25
                          </div>
                        </div>
                        {runningAction === "standard" ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Play className="h-4 w-4" />
                        )}
                      </button>

                      <button
                        onClick={() => void handleRunTask("burst")}
                        disabled={runningAction !== null}
                        className="flex items-center justify-between rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-3 text-left text-xs font-semibold text-cyan-100 transition hover:bg-cyan-500/20 disabled:opacity-50"
                      >
                        <div>
                          <div>10x Batch Burst</div>
                          <div className="font-mono text-[11px] font-normal text-cyan-300/80">
                            250 credits · Fast Burn
                          </div>
                        </div>
                        {runningAction === "burst" ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Zap className="h-4 w-4 text-cyan-300" />
                        )}
                      </button>

                      <button
                        onClick={() => void handleRunTask("heavy_reasoning")}
                        disabled={runningAction !== null}
                        className="flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-3 text-left text-xs font-semibold text-amber-100 transition hover:bg-amber-500/20 disabled:opacity-50"
                      >
                        <div>
                          <div>Heavy Reasoning Loop</div>
                          <div className="font-mono text-[11px] font-normal text-amber-300/80">
                            150 credits · High COGS
                          </div>
                        </div>
                        {runningAction === "heavy_reasoning" ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Flame className="h-4 w-4 text-amber-400" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Live Execution Terminal & Stripe Meter Proof */}
                  <div className="rk-surface space-y-3 rounded-2xl border border-white/[0.08] p-5">
                    <div className="flex items-center justify-between">
                      <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                        <Terminal className="h-3.5 w-3.5 text-emerald-400" />
                        Execution Terminal &amp; Live Stripe Meter Proof
                      </h3>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {runs.length} {runs.length === 1 ? "run" : "runs"}
                      </span>
                    </div>

                    {runs.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-white/10 bg-[#06080e]/60 py-10 text-center text-xs text-slate-500">
                        Run any AI task above to watch RailKit&apos;s &lt;5ms
                        Credit Gatekeeper deduct credits and emit a live Stripe
                        Billing Meter Event.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {runs.map((run, idx) => (
                          <div
                            key={`${run.stripeMeterEventId}-${idx}`}
                            className="rk-animate-in overflow-hidden rounded-xl border border-white/[0.08] bg-[#06080e]"
                          >
                            {/* Terminal Result Header */}
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] bg-white/[0.02] px-4 py-2 text-xs">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                                <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-300 ring-1 ring-inset ring-emerald-500/25">
                                  {run.actionLabel}
                                </span>
                                <span className="font-mono text-[11px] text-cyan-300 tabular-nums">
                                  Gatekeeper {run.latencyMs}ms
                                </span>
                                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                                  -{run.creditsConsumed} cr
                                </span>
                              </div>
                              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                                {run.timestamp}
                              </span>
                            </div>

                            <div className="space-y-3 p-4">
                              <p className="text-sm leading-relaxed text-slate-200">
                                {run.output}
                              </p>
                              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 font-mono text-[10px] text-slate-500 tabular-nums">
                                <span>
                                  Stripe Meter Event:{" "}
                                  <span className="text-indigo-300">
                                    {run.stripeMeterEventId}
                                  </span>
                                </span>
                                <span>
                                  Rev ${run.revenueUsd.toFixed(2)} · COGS $
                                  {run.shadowCogsUsd.toFixed(3)} · Margin{" "}
                                  <span
                                    className={
                                      run.marginPercent < 40
                                        ? "font-semibold text-rose-400"
                                        : run.marginPercent <= 70
                                        ? "font-semibold text-amber-400"
                                        : "font-semibold text-emerald-400"
                                    }
                                  >
                                    {run.marginPercent}%
                                  </span>
                                </span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="rk-surface space-y-3 rounded-2xl border border-dashed border-white/10 p-10 text-center">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-white/[0.04] ring-1 ring-inset ring-white/10">
                  <Lock className="h-5 w-5 text-slate-400" />
                </div>
                <h2 className="text-base font-semibold text-white">
                  Workspace Locked — Complete Live Stripe Checkout to Unlock
                </h2>
                <p className="mx-auto max-w-lg text-xs leading-relaxed text-slate-400">
                  Select United States (USD), Europe (EUR), or India (INR · 40%
                  PPP) above and click{" "}
                  <strong className="text-slate-200">
                    Buy Starter Pack on Stripe
                  </strong>{" "}
                  using test card{" "}
                  <code className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-emerald-300">
                    4242 4242 4242 4242
                  </code>
                  .
                </p>
              </div>
            )}
          </>
        )}
      </main>

      {/* Stripe-Grade HTTP 402 Drop-In Top-Up Modal */}
      {paywall402 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
          <div className="rk-animate-in relative w-full max-w-md overflow-hidden rounded-3xl border border-rose-500/35 bg-gradient-to-b from-[#131826] to-[#0a0e18] p-6 shadow-2xl shadow-rose-950/50">
            {/* Top accent gradient bar */}
            <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-400" />

            <div className="space-y-5">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400 ring-1 ring-inset ring-rose-500/35">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-rose-300 ring-1 ring-inset ring-rose-500/30 tabular-nums">
                    HTTP 402 Payment Required · {paywall402.latencyMs}ms
                  </div>
                  <h3 className="mt-1.5 text-lg font-semibold tracking-tight text-white">
                    Credit Circuit Breaker Activated
                  </h3>
                </div>
              </div>

              <p className="text-xs leading-relaxed text-slate-300">
                RailKit intercepted this AI call before invoking your LLM
                provider to protect gross margin and prevent unpaid inference
                spend.
              </p>

              {/* Credit Deficit Comparison Strip */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-white/[0.07] bg-[#06080e] p-3">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">
                    Required Credits
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-bold text-white tabular-nums">
                    {paywall402.creditsNeeded.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-xl border border-rose-500/25 bg-rose-500/[0.06] p-3">
                  <div className="text-[10px] uppercase tracking-wider text-rose-300/80">
                    Available Balance
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-bold text-rose-300 tabular-nums">
                    {paywall402.remainingCredits.toLocaleString()}
                  </div>
                </div>
              </div>

              {/* Instant Top-Up Pack Card */}
              <div className="flex items-center justify-between rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.07] p-4 text-xs">
                <div>
                  <div className="font-semibold text-white">
                    Instant Credit Top-Up Pack
                  </div>
                  <div className="mt-0.5 text-[11px] text-emerald-200/80">
                    +{(workspace?.blueprint.topupCredits || 1000).toLocaleString()}{" "}
                    {workspace?.blueprint.unitLabel || "Credits"} · Mints live
                    Stripe Credit Grant
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-lg font-bold text-emerald-300 tabular-nums">
                    $10
                  </div>
                  <div className="font-mono text-[10px] text-slate-400">
                    USD
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  onClick={() => setPaywall402(null)}
                  className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-xs font-medium text-slate-300 transition hover:bg-white/[0.07] hover:text-white"
                >
                  Cancel
                </button>
                <button
                  onClick={() => void handleCheckout("topup")}
                  disabled={topupLoading}
                  className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-emerald-600/30 ring-1 ring-inset ring-white/20 transition hover:from-emerald-500 hover:to-teal-400 disabled:opacity-50"
                >
                  {topupLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CreditCard className="h-3.5 w-3.5" />
                  )}
                  Top Up $10 USD on Stripe
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
