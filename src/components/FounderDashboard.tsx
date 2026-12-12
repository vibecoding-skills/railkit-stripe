"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  CreditCard,
  ExternalLink,
  Flame,
  Globe,
  KeyRound,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  Rocket,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Zap,
} from "lucide-react";
import { TopNav } from "./TopNav";
import { ARCHITECT_PRESETS } from "@/lib/architect";
import type {
  PricingBlueprint,
  RailKitState,
  RegionCode,
  StripeAccountStatus,
} from "@/lib/types";

interface PnlSummary {
  totalRevenueUsd: number;
  totalShadowCogsUsd: number;
  grossProfitUsd: number;
  grossMarginPercent: number;
  totalMeteredCalls: number;
  totalCreditsBurned: number;
  avgGatekeeperLatencyMs: number;
  blocked402Count: number;
  marginAlert: boolean;
}

interface StatusResponse {
  stripe: StripeAccountStatus;
  state: RailKitState;
  pnl: PnlSummary;
}

interface PreviewResponse {
  customer: RailKitState["customers"][number] | null;
  invoicePreview: {
    currency: string;
    subtotal: number;
    total: number;
    amountDue: number;
    lines: Array<{
      description: string | null;
      amount: number;
      quantity: number | null;
    }>;
  } | null;
  creditBalance: {
    availableAmount: number;
    ledgerAmount: number;
    currency: string;
  } | null;
  previewNote?: string;
}

type DashboardTab = "architect" | "telemetry" | "licenses" | "billing";

function getMarginHealth(marginPercent: number) {
  if (marginPercent < 40) {
    return {
      tier: "critical" as const,
      label: "Critical Margin",
      textClass: "text-rose-400",
      badgeClass:
        "bg-rose-500/15 text-rose-300 ring-1 ring-inset ring-rose-500/30",
      barClass: "bg-gradient-to-r from-rose-600 to-rose-400",
      borderAccent: "border-t-rose-500/70",
    };
  }
  if (marginPercent <= 70) {
    return {
      tier: "warning" as const,
      label: "Margin Alert",
      textClass: "text-amber-400",
      badgeClass:
        "bg-amber-500/15 text-amber-300 ring-1 ring-inset ring-amber-500/30",
      barClass: "bg-gradient-to-r from-amber-500 to-yellow-400",
      borderAccent: "border-t-amber-500/70",
    };
  }
  return {
    tier: "healthy" as const,
    label: "Healthy",
    textClass: "text-emerald-400",
    badgeClass:
      "bg-emerald-500/15 text-emerald-300 ring-1 ring-inset ring-emerald-500/30",
    barClass: "bg-gradient-to-r from-emerald-500 to-teal-300",
    borderAccent: "border-t-emerald-500/70",
  };
}

export function FounderDashboard() {
  const [tab, setTab] = useState<DashboardTab>("architect");
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);

  // Architect form state
  const [productName, setProductName] = useState(
    ARCHITECT_PRESETS[0].productName
  );
  const [description, setDescription] = useState(
    ARCHITECT_PRESETS[0].description
  );
  const [modelStack, setModelStack] = useState(ARCHITECT_PRESETS[0].modelStack);
  const [avgCostPerCallUsd, setAvgCostPerCallUsd] = useState(
    String(ARCHITECT_PRESETS[0].avgCostPerCallUsd)
  );
  const [blueprint, setBlueprint] = useState<PricingBlueprint | null>(null);
  const [architectLoading, setArchitectLoading] = useState(false);
  const [provisioning, setProvisioning] = useState(false);

  // Checkout / Gatekeeper / Billing action states
  const [checkoutRegionLoading, setCheckoutRegionLoading] =
    useState<RegionCode | null>(null);
  const [simActionLoading, setSimActionLoading] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [deviceInput, setDeviceInput] = useState("MacBook Pro M4");
  const [licenseTestResult, setLicenseTestResult] = useState<string | null>(
    null
  );

  // Billing Preview & Test Clock state
  const [previewData, setPreviewData] = useState<PreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [clockLoading, setClockLoading] = useState(false);
  const [portalLoading, setPortalLoading] = useState(false);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/status", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as StatusResponse;
      setStatus(data);
      if (data.state.workspace && !blueprint) {
        setBlueprint(data.state.workspace.blueprint);
      }
    } catch {
      // ignore transient polling error
    } finally {
      setLoading(false);
    }
  }, [blueprint]);

  useEffect(() => {
    void fetchStatus();
    const timer = setInterval(() => {
      void fetchStatus();
    }, 4000);
    return () => clearInterval(timer);
  }, [fetchStatus]);

  // Verify Stripe Checkout return if user ran checkout from Founder Dashboard
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get("session_id");
    if (!sessionId) return;

    (async () => {
      setBanner({
        type: "info",
        text: "Verifying Stripe Checkout Session, minting License Key & Credit Grant…",
      });
      try {
        const res = await fetch(
          `/api/checkout/verify?session_id=${encodeURIComponent(sessionId)}`
        );
        const data = (await res.json()) as {
          verified?: boolean;
          error?: string;
          license?: { key: string } | null;
        };
        if (res.ok && data.verified) {
          setBanner({
            type: "success",
            text: `Stripe Checkout fulfilled! License key ${
              data.license?.key?.slice(0, 16) || ""
            }… and prepaid Credit Grant are live.`,
          });
          await fetchStatus();
          setTab("telemetry");
        } else {
          setBanner({
            type: "error",
            text: data.error || "Could not verify checkout session.",
          });
        }
      } catch {
        setBanner({
          type: "error",
          text: "Network error verifying checkout session.",
        });
      } finally {
        window.history.replaceState({}, "", "/");
      }
    })();
  }, [fetchStatus]);

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(id);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  };

  const applyPreset = (presetId: string) => {
    const preset = ARCHITECT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setProductName(preset.productName);
    setDescription(preset.description);
    setModelStack(preset.modelStack);
    setAvgCostPerCallUsd(String(preset.avgCostPerCallUsd));
  };

  const handleGenerateBlueprint = async () => {
    setArchitectLoading(true);
    setBanner(null);
    try {
      const res = await fetch("/api/architect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productName,
          description,
          modelStack,
          avgCostPerCallUsd: Number(avgCostPerCallUsd) || 0.045,
        }),
      });
      const data = (await res.json()) as {
        blueprint?: PricingBlueprint;
        error?: string;
      };
      if (!res.ok || !data.blueprint) {
        throw new Error(data.error || "Failed to design pricing blueprint");
      }
      setBlueprint(data.blueprint);
      setBanner({
        type: "success",
        text: `AI Pricing Architect generated a ${data.blueprint.targetGrossMarginPercent}% margin blueprint for ${data.blueprint.productName} (${data.blueprint.generatedBy}).`,
      });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Architect error",
      });
    } finally {
      setArchitectLoading(false);
    }
  };

  const handleProvision = async () => {
    const targetBlueprint = blueprint;
    if (!targetBlueprint) return;
    setProvisioning(true);
    setBanner(null);
    try {
      const res = await fetch("/api/provision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ blueprint: targetBlueprint }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Stripe provisioning failed");
      }
      await fetchStatus();
      setBanner({
        type: "success",
        text: `Provisioned ${targetBlueprint.productName} live to Stripe Sandbox — Billing Meter, Multi-Currency Prices, Entitlements & Geo-PPP Promo Code are active!`,
      });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Provisioning failed",
      });
    } finally {
      setProvisioning(false);
    }
  };

  const handleStartCheckout = async (region: RegionCode) => {
    setCheckoutRegionLoading(region);
    setBanner(null);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          region,
          mode: "initial",
          returnPath: "/demo-app",
        }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || "Failed to create Checkout Session");
      }
      window.location.href = data.url;
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Checkout error",
      });
      setCheckoutRegionLoading(null);
    }
  };

  const handleSimulateAction = async (
    action: "standard" | "burst" | "heavy_reasoning"
  ) => {
    const activeCustomer = status?.state.customers[0];
    if (!activeCustomer) {
      setBanner({
        type: "info",
        text: "Complete a live Stripe Checkout first (via US/EU/IN buyer button or /demo-app) to simulate metered AI calls.",
      });
      return;
    }
    setSimActionLoading(action);
    try {
      const res = await fetch("/api/gatekeeper/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: activeCustomer.id,
          action,
        }),
      });
      const data = (await res.json()) as {
        blocked?: boolean;
        reason?: string;
        latencyMs?: number;
        creditsConsumed?: number;
        remainingCredits?: number;
        stripeMeterEventId?: string;
      };
      if (res.status === 402) {
        setBanner({
          type: "error",
          text: `HTTP 402 Circuit Breaker tripped in ${data.latencyMs}ms — credits depleted! Top up $10 USD on /demo-app or via Checkout.`,
        });
      } else if (res.status === 403) {
        setBanner({
          type: "error",
          text: `HTTP 403 Blocked in ${data.latencyMs}ms — License key has been revoked.`,
        });
      } else if (res.ok) {
        setBanner({
          type: "success",
          text: `Executed ${action} (-${data.creditsConsumed} credits) in ${data.latencyMs}ms · Stripe Meter Event ${data.stripeMeterEventId}`,
        });
      }
      await fetchStatus();
    } catch {
      setBanner({ type: "error", text: "Failed to execute gatekeeper call." });
    } finally {
      setSimActionLoading(null);
    }
  };

  const handleRevokeOrRestore = async (
    licenseId: string,
    action: "revoke" | "restore"
  ) => {
    try {
      const res = await fetch("/api/licenses/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ licenseId, action }),
      });
      if (res.ok) {
        setBanner({
          type: "info",
          text:
            action === "revoke"
              ? "License key revoked instantly — all API calls from this key now return HTTP 403."
              : "License key restored to active.",
        });
        await fetchStatus();
      }
    } catch {
      // ignore
    }
  };

  const handleTestDeviceActivation = async (key: string) => {
    setLicenseTestResult(null);
    try {
      const res = await fetch("/api/licenses/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, deviceLabel: deviceInput }),
      });
      const data = (await res.json()) as { valid?: boolean; reason?: string };
      setLicenseTestResult(
        data.valid
          ? `Allowed — Device "${deviceInput}" activated.`
          : `Blocked — ${data.reason || "Activation rejected"}`
      );
      await fetchStatus();
    } catch {
      setLicenseTestResult("Verification request failed.");
    }
  };

  const handleLoadBillingPreview = async () => {
    const activeCustomer = status?.state.customers[0];
    if (!activeCustomer) return;
    setPreviewLoading(true);
    try {
      const res = await fetch(
        `/api/billing/preview?customerId=${encodeURIComponent(
          activeCustomer.id
        )}`
      );
      const data = (await res.json()) as PreviewResponse;
      setPreviewData(data);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleAdvanceClock = async () => {
    const activeCustomer = status?.state.customers[0];
    if (!activeCustomer) return;
    setClockLoading(true);
    setBanner({
      type: "info",
      text: "Advancing Stripe Test Clock by +32 days and finalizing metered invoice…",
    });
    try {
      const res = await fetch("/api/billing/advance-clock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerId: activeCustomer.id, days: 32 }),
      });
      const data = (await res.json()) as {
        error?: string;
        invoice?: {
          number?: string | null;
          id: string;
          total: number;
          currency: string;
        };
      };
      if (!res.ok) {
        throw new Error(data.error || "Clock advance failed");
      }
      setBanner({
        type: "success",
        text: data.invoice
          ? `Test Clock advanced +32 days! Finalized invoice ${
              data.invoice.number || data.invoice.id
            } (${data.invoice.currency} ${data.invoice.total.toFixed(2)}).`
          : "Test Clock advanced +32 days! Refresh preview to inspect invoice status.",
      });
      await fetchStatus();
      await handleLoadBillingPreview();
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Test Clock error",
      });
    } finally {
      setClockLoading(false);
    }
  };

  const handleOpenPortal = async () => {
    const activeCustomer = status?.state.customers[0];
    if (!activeCustomer) return;
    setPortalLoading(true);
    try {
      const res = await fetch("/api/billing/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: activeCustomer.id,
          returnPath: "/",
        }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || "Could not open Stripe Billing Portal");
      }
      window.open(data.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Portal error",
      });
    } finally {
      setPortalLoading(false);
    }
  };

  const workspace = status?.state.workspace ?? null;
  const activeCustomer = status?.state.customers[0] ?? null;
  const pnl = status?.pnl;

  const meterEventName = workspace?.stripe.meterEventName || "rk_voxdub_credits";
  const sdkSnippet = `import { RailKit } from "@railkit/sdk";
const rk = new RailKit({ meter: "${meterEventName}" });
const gate = await rk.gatekeeper.execute({ customerId, credits: 25 }); // <5ms + HTTP 402 + Stripe Meter`;

  // 4-Step Live Demo Ribbon Progress
  const stepProvisionDone = Boolean(workspace);
  const stepCheckoutDone = (status?.state.customers.length ?? 0) > 0;
  const stepMeterDone = (pnl?.totalMeteredCalls ?? 0) > 0;
  const stepInvoiceDone = Boolean(
    status?.state.customers.some((c) => Boolean(c.finalizedInvoice))
  );

  const demoSteps: Array<{
    step: number;
    label: string;
    done: boolean;
    targetTab: DashboardTab;
  }> = [
    {
      step: 1,
      label: "Provision Stripe Objects",
      done: stepProvisionDone,
      targetTab: "architect",
    },
    {
      step: 2,
      label: "Complete US/Global Checkout",
      done: stepCheckoutDone,
      targetTab: "architect",
    },
    {
      step: 3,
      label: "Stream Live AI Meter Events",
      done: stepMeterDone,
      targetTab: "telemetry",
    },
    {
      step: 4,
      label: "Finalize 30-Day Test Clock Invoice",
      done: stepInvoiceDone,
      targetTab: "billing",
    },
  ];

  const completedStepsCount = demoSteps.filter((s) => s.done).length;
  const currentStepIndex = demoSteps.findIndex((s) => !s.done);

  // Gross Margin health styling
  const marginPct = pnl ? Math.max(0, Math.min(100, pnl.grossMarginPercent)) : 100;
  const marginHealth = getMarginHealth(pnl ? pnl.grossMarginPercent : 100);

  // Revenue vs Shadow COGS bar ratios
  const revUsd = pnl?.totalRevenueUsd ?? 0;
  const cogsUsd = pnl?.totalShadowCogsUsd ?? 0;
  const maxBar = Math.max(revUsd, cogsUsd, 0.01);
  const revBarPct = revUsd > 0 ? Math.max(6, (revUsd / maxBar) * 100) : 0;
  const cogsBarPct = cogsUsd > 0 ? Math.max(4, (cogsUsd / maxBar) * 100) : 0;

  return (
    <div className="rk-ambient-bg min-h-screen">
      <TopNav
        stripeStatus={status?.stripe ?? null}
        productName={workspace?.blueprint.productName ?? null}
      />

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6">
        {/* Guided 4-Step Live Rail Progress Bar */}
        <section
          aria-label="Live Demo Progress"
          className="rk-surface relative overflow-hidden rounded-2xl border border-white/[0.08] px-4 py-3"
        >
          {/* Top thin progress track */}
          <div className="absolute inset-x-0 top-0 h-[2px] bg-white/[0.05]">
            <div
              className="h-full bg-gradient-to-r from-indigo-500 via-violet-400 to-emerald-400 transition-all duration-500 ease-out"
              style={{ width: `${(completedStepsCount / 4) * 100}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-indigo-300 ring-1 ring-inset ring-indigo-400/25">
                Live Rail
              </span>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {completedStepsCount}/4 complete
              </span>
            </div>

            <ol className="flex flex-1 flex-wrap items-center justify-start gap-2 sm:justify-end lg:gap-3">
              {demoSteps.map((s, idx) => {
                const isCurrent = idx === currentStepIndex;
                return (
                  <li key={s.step} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTab(s.targetTab);
                        if (s.targetTab === "billing" && activeCustomer) {
                          void handleLoadBillingPreview();
                        }
                      }}
                      className={`group flex items-center gap-2 rounded-lg px-2.5 py-1 text-xs transition-all ${
                        s.done
                          ? "bg-emerald-500/10 text-emerald-200 ring-1 ring-inset ring-emerald-500/25 hover:bg-emerald-500/15"
                          : isCurrent
                          ? "bg-indigo-500/15 text-white ring-1 ring-inset ring-indigo-400/40 hover:bg-indigo-500/20"
                          : "bg-white/[0.02] text-slate-400 ring-1 ring-inset ring-white/[0.06] hover:bg-white/[0.05] hover:text-slate-200"
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-semibold ${
                          s.done
                            ? "bg-emerald-500 text-slate-950"
                            : isCurrent
                            ? "bg-indigo-500 text-white shadow-sm shadow-indigo-500/60"
                            : "bg-slate-800 text-slate-400"
                        }`}
                      >
                        {s.done ? <Check className="h-2.5 w-2.5 stroke-[3]" /> : s.step}
                      </span>
                      <span className="font-medium tracking-tight">
                        {s.label}
                      </span>
                    </button>
                    {idx < demoSteps.length - 1 && (
                      <span
                        className={`hidden h-px w-3 xl:block ${
                          s.done ? "bg-emerald-500/50" : "bg-white/10"
                        }`}
                      />
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* Status / Alert Banner */}
        {banner && (
          <div
            className={`rk-animate-in flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm backdrop-blur-md ${
              banner.type === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                : banner.type === "error"
                ? "border-rose-500/30 bg-rose-500/10 text-rose-200"
                : "border-indigo-500/30 bg-indigo-500/10 text-indigo-200"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {banner.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              ) : banner.type === "error" ? (
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
              ) : (
                <Sparkles className="h-4 w-4 shrink-0 text-indigo-400" />
              )}
              <span>{banner.text}</span>
            </div>
            <button
              onClick={() => setBanner(null)}
              className="rounded-md px-2 py-0.5 text-xs opacity-70 transition hover:bg-white/10 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Top KPI Strip */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* KPI 1: Live AI Gross Margin + Health Bar */}
          <div
            className={`rk-surface rk-surface-hover rounded-2xl border border-white/[0.08] border-t-2 ${marginHealth.borderAccent} p-4`}
          >
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-medium">Live AI Gross Margin</span>
              <Activity className={`h-4 w-4 ${marginHealth.textClass}`} />
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span
                className={`font-mono text-2xl font-semibold tracking-tight tabular-nums ${
                  pnl ? marginHealth.textClass : "text-white"
                }`}
              >
                {pnl ? `${pnl.grossMarginPercent}%` : "—"}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${marginHealth.badgeClass}`}
              >
                {pnl ? marginHealth.label : "Ready"}
              </span>
            </div>
            {/* Live Gross Margin % Health Bar */}
            <div className="mt-2.5 space-y-1.5">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                <div
                  className={`h-full rounded-full transition-all duration-500 ease-out ${marginHealth.barClass}`}
                  style={{ width: `${pnl ? Math.max(4, marginPct) : 100}%` }}
                />
              </div>
              <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                Rev ${(pnl?.totalRevenueUsd ?? 0).toFixed(2)} · COGS $
                {(pnl?.totalShadowCogsUsd ?? 0).toFixed(3)}
              </p>
            </div>
          </div>

          {/* KPI 2: Gatekeeper Latency */}
          <div className="rk-surface rk-surface-hover rounded-2xl border border-white/[0.08] border-t-2 border-t-cyan-500/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-medium">Gatekeeper Latency</span>
              <Zap className="h-4 w-4 text-cyan-400" />
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="font-mono text-2xl font-semibold tracking-tight text-white tabular-nums">
                {pnl ? `${pnl.avgGatekeeperLatencyMs}ms` : "1.8ms"}
              </span>
              <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-cyan-300 ring-1 ring-inset ring-cyan-400/25">
                &lt;5ms SLA
              </span>
            </div>
            <p className="mt-3.5 font-mono text-[11px] text-slate-400 tabular-nums">
              {pnl?.totalMeteredCalls ?? 0} metered calls ·{" "}
              <span
                className={
                  (pnl?.blocked402Count ?? 0) > 0
                    ? "text-rose-300"
                    : "text-slate-400"
                }
              >
                {pnl?.blocked402Count ?? 0} HTTP 402 blocks
              </span>
            </p>
          </div>

          {/* KPI 3: Active Customer Credits */}
          <div className="rk-surface rk-surface-hover rounded-2xl border border-white/[0.08] border-t-2 border-t-indigo-500/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-medium">Active Customer Credits</span>
              <CreditCard className="h-4 w-4 text-indigo-400" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold tracking-tight text-white tabular-nums">
                {activeCustomer
                  ? activeCustomer.creditsBalance.toLocaleString()
                  : "0"}
              </span>
              <span className="text-xs text-slate-400">
                {workspace?.blueprint.unitLabel || "Credits"}
              </span>
            </div>
            <p className="mt-3.5 font-mono text-[11px] text-slate-400 tabular-nums">
              {status?.state.customers.length ?? 0} customers ·{" "}
              {status?.state.licenses.filter((l) => l.status === "active")
                .length ?? 0}{" "}
              active keys
            </p>
          </div>

          {/* KPI 4: India Export Guardrails */}
          <div className="rk-surface rk-surface-hover rounded-2xl border border-white/[0.08] border-t-2 border-t-emerald-500/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-medium">India Export Guardrails</span>
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="font-mono text-2xl font-semibold tracking-tight text-emerald-300 tabular-nums">
                100% Pass
              </span>
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 ring-1 ring-inset ring-emerald-400/25">
                RBI / FEMA
              </span>
            </div>
            <p className="mt-3.5 text-[11px] text-slate-400">
              USD/EUR non-IN address + service desc enforced
            </p>
          </div>
        </section>

        {/* Workflow Tab Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                {
                  id: "architect",
                  label: "1. AI Architect & Provisioner",
                  icon: Rocket,
                },
                {
                  id: "telemetry",
                  label: "2. Live AI P&L & Telemetry",
                  icon: Activity,
                },
                {
                  id: "licenses",
                  label: "3. License Key Vault",
                  icon: KeyRound,
                },
                {
                  id: "billing",
                  label: "4. Test Clock, Invoices & Nexus",
                  icon: Clock,
                },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setTab(item.id);
                    if (item.id === "billing" && activeCustomer) {
                      void handleLoadBillingPreview();
                    }
                  }}
                  className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition-all duration-150 ${
                    active
                      ? "bg-indigo-500/20 text-indigo-100 shadow-sm shadow-indigo-950/50 ring-1 ring-inset ring-indigo-400/40"
                      : "text-slate-400 hover:bg-white/[0.05] hover:text-slate-100"
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${
                      active ? "text-indigo-300" : "text-slate-500"
                    }`}
                  />
                  {item.label}
                </button>
              );
            })}
          </div>

          <button
            onClick={() => void fetchStatus()}
            className="flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-white/15 hover:bg-white/[0.06] hover:text-white"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            Sync Live State
          </button>
        </div>

        {/* TAB 1: AI ARCHITECT & 1-CLICK STRIPE PROVISIONER */}
        {tab === "architect" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left: Input + Presets */}
            <div className="space-y-4 lg:col-span-5">
              <div className="rk-surface space-y-4 rounded-2xl border border-white/[0.08] p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold tracking-tight text-white">
                      AI Pricing Architect
                    </h2>
                    <p className="text-xs text-slate-400">
                      Describe your AI SaaS product to synthesize Stripe hybrid
                      pricing.
                    </p>
                  </div>
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 ring-1 ring-inset ring-indigo-400/25">
                    <Sparkles className="h-4 w-4 text-indigo-300" />
                  </div>
                </div>

                {/* 1-Click Presets */}
                <div>
                  <label className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Instant Presets
                  </label>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {ARCHITECT_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset.id)}
                        className={`rounded-xl border px-2.5 py-2 text-left text-xs transition-all ${
                          productName === preset.productName
                            ? "border-indigo-400/60 bg-indigo-500/15 text-indigo-100 shadow-sm shadow-indigo-950/60"
                            : "border-white/[0.08] bg-white/[0.02] text-slate-300 hover:border-white/15 hover:bg-white/[0.04]"
                        }`}
                      >
                        <div className="truncate font-medium">
                          {preset.productName}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                          ${preset.avgCostPerCallUsd}/call
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-medium text-slate-300">
                      Product Name
                    </label>
                    <input
                      value={productName}
                      onChange={(e) => setProductName(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/[0.08] bg-[#07090f] px-3 py-2 text-sm text-white outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                      placeholder="e.g. VoxDub AI"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-300">
                      Product Description
                    </label>
                    <textarea
                      rows={3}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/[0.08] bg-[#07090f] px-3 py-2 text-sm text-white outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-medium text-slate-300">
                        AI Model Stack
                      </label>
                      <input
                        value={modelStack}
                        onChange={(e) => setModelStack(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-white/[0.08] bg-[#07090f] px-3 py-2 font-mono text-xs text-white outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-300">
                        Est. COGS / Call (USD)
                      </label>
                      <input
                        type="number"
                        step="0.005"
                        value={avgCostPerCallUsd}
                        onChange={(e) => setAvgCostPerCallUsd(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-white/[0.08] bg-[#07090f] px-3 py-2 font-mono text-xs text-white tabular-nums outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => void handleGenerateBlueprint()}
                  disabled={architectLoading}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 ring-1 ring-inset ring-white/15 transition hover:from-indigo-500 hover:to-violet-500 disabled:opacity-60"
                >
                  {architectLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  Generate Optimal Stripe Pricing Blueprint
                </button>
              </div>

              {/* Quick Buyer Checkout Launcher */}
              {workspace && (
                <div className="rk-surface space-y-3 rounded-2xl border border-white/[0.08] p-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-white">
                        Test Live Global Checkout
                      </h3>
                      <p className="text-xs text-slate-400">
                        Launches export-safe Stripe Checkout &amp; redirects to{" "}
                        <code className="font-mono text-emerald-300">
                          /demo-app
                        </code>
                      </p>
                    </div>
                    <Globe className="h-4 w-4 text-emerald-400" />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        {
                          region: "US",
                          title: "US Buyer",
                          sub: `$${workspace.blueprint.starterPackUsd} USD`,
                        },
                        {
                          region: "EU",
                          title: "EU Buyer",
                          sub: `€${workspace.blueprint.starterPackEur} EUR`,
                        },
                        {
                          region: "IN",
                          title: "India PPP",
                          sub: `₹${workspace.blueprint.starterPackInr} (-40%)`,
                        },
                      ] as const
                    ).map((btn) => (
                      <button
                        key={btn.region}
                        onClick={() => void handleStartCheckout(btn.region)}
                        disabled={checkoutRegionLoading !== null}
                        className="group rounded-xl border border-white/[0.08] bg-white/[0.02] p-2.5 text-left transition-all hover:border-emerald-500/50 hover:bg-emerald-500/10 disabled:opacity-50"
                      >
                        <div className="flex items-center justify-between text-xs font-medium text-white">
                          <span>{btn.title}</span>
                          {checkoutRegionLoading === btn.region ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                          ) : (
                            <ArrowUpRight className="h-3.5 w-3.5 text-slate-500 transition group-hover:text-emerald-300" />
                          )}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-emerald-300 tabular-nums">
                          {btn.sub}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right: Generated Blueprint & Live Stripe Objects */}
            <div className="space-y-4 lg:col-span-7">
              {blueprint ? (
                <div className="rk-surface rk-animate-in space-y-5 rounded-2xl border border-indigo-500/30 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-semibold tracking-tight text-white">
                          {blueprint.productName}
                        </h3>
                        <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-300 ring-1 ring-inset ring-emerald-500/30 tabular-nums">
                          Target Margin: {blueprint.targetGrossMarginPercent}%
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-300">
                        {blueprint.tagline}
                      </p>
                    </div>
                    <button
                      onClick={() => void handleProvision()}
                      disabled={provisioning || !status?.stripe.connected}
                      className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-600/25 ring-1 ring-inset ring-white/15 transition hover:from-emerald-500 hover:to-teal-400 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {provisioning ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Rocket className="h-4 w-4" />
                      )}
                      {workspace
                        ? "Re-Provision to Stripe Sandbox"
                        : "Provision Live to Stripe Sandbox"}
                    </button>
                  </div>

                  <p className="rounded-xl border border-white/[0.06] bg-[#07090f]/90 p-3.5 text-xs leading-relaxed text-slate-300">
                    {blueprint.rationale}
                  </p>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                      <div className="text-[11px] text-slate-400">
                        Starter Pack
                      </div>
                      <div className="mt-1 font-mono text-base font-semibold text-white tabular-nums">
                        ${blueprint.starterPackUsd} USD
                      </div>
                      <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                        €{blueprint.starterPackEur} · ₹{blueprint.starterPackInr}
                      </div>
                    </div>
                    <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                      <div className="text-[11px] text-slate-400">
                        Included Credits
                      </div>
                      <div className="mt-1 font-mono text-base font-semibold text-white tabular-nums">
                        {blueprint.includedCredits.toLocaleString()}
                      </div>
                      <div className="text-[11px] text-emerald-400">
                        Stripe Credit Grant
                      </div>
                    </div>
                    <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                      <div className="text-[11px] text-slate-400">
                        Metered Overage
                      </div>
                      <div className="mt-1 font-mono text-base font-semibold text-white tabular-nums">
                        $0.0{blueprint.meteredRateCentsPerCredit}/cr
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Sub-cent Billing Meter
                      </div>
                    </div>
                    <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                      <div className="text-[11px] text-slate-400">
                        Geo-PPP India
                      </div>
                      <div className="mt-1 font-mono text-base font-semibold text-cyan-300 tabular-nums">
                        {blueprint.geoPppDiscountPercent}% OFF
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Auto-applied INR promo
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rk-surface flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 p-12 text-center">
                  <Layers className="h-8 w-8 text-slate-600" />
                  <p className="mt-3 text-sm font-medium text-slate-300">
                    Click &ldquo;Generate Optimal Stripe Pricing Blueprint&rdquo;
                    to begin
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    RailKit designs your hybrid credit + metered model and
                    provisions every Stripe object in one click.
                  </p>
                </div>
              )}

              {/* Live Provisioned Stripe Sandbox Objects */}
              {workspace && (
                <div className="rk-surface rk-animate-in space-y-4 rounded-2xl border border-emerald-500/25 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        Live Provisioned Stripe Sandbox Objects
                      </h3>
                      <p className="text-xs text-slate-400">
                        Every object below exists right now in your connected
                        Stripe Sandbox.
                      </p>
                    </div>
                    <a
                      href={workspace.dashboardLinks.billing}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/30 bg-indigo-500/15 px-3 py-1 text-xs font-medium text-indigo-200 transition hover:border-indigo-400/60 hover:bg-indigo-500/25 hover:text-white"
                    >
                      Stripe Billing Dashboard
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {[
                      {
                        label: "Billing Meter",
                        id: workspace.stripe.meterId,
                        sub: `event_name: ${workspace.stripe.meterEventName}`,
                        href: workspace.dashboardLinks.meter,
                      },
                      {
                        label: "SaaS Product",
                        id: workspace.stripe.productId,
                        sub: `Starter ${workspace.stripe.starterPriceId}`,
                        href: workspace.dashboardLinks.product,
                      },
                      {
                        label: "Metered Overage Price",
                        id: workspace.stripe.meteredPriceId,
                        sub: `Base ${workspace.stripe.basePriceId}`,
                        href: workspace.dashboardLinks.product,
                      },
                      {
                        label: "Geo-PPP Promo Code (40%)",
                        id: workspace.stripe.promoCode,
                        sub: `Coupon ${workspace.stripe.couponId}`,
                        href: workspace.dashboardLinks.coupon,
                      },
                      {
                        label: "Stripe Entitlements",
                        id: `${workspace.stripe.entitlementFeatureIds.length} Features Attached`,
                        sub: workspace.stripe.entitlementFeatureIds
                          .map((e) => e.featureId)
                          .join(", "),
                        href: workspace.dashboardLinks.entitlements,
                      },
                      {
                        label: "Usage Threshold Alert",
                        id:
                          workspace.stripe.alertId ||
                          `Handled (${workspace.stripe.alertStatus})`,
                        sub:
                          workspace.stripe.alertStatus === "active"
                            ? `Triggers at >= ${workspace.blueprint.alertThresholdCredits} credits`
                            : workspace.stripe.alertNote || "Fallback active",
                        href: workspace.dashboardLinks.billing,
                      },
                    ].map((obj) => (
                      <div
                        key={obj.label}
                        className="group rounded-xl border border-white/[0.07] bg-[#07090f]/90 p-3 transition-all hover:border-indigo-500/45"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-slate-400">
                            {obj.label}
                          </span>
                          <a
                            href={obj.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-indigo-300 ring-1 ring-inset ring-white/[0.08] transition hover:bg-indigo-500/20 hover:text-indigo-100 hover:ring-indigo-400/40"
                          >
                            Stripe
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        </div>
                        <div className="mt-1.5 truncate font-mono text-xs font-medium text-emerald-300 tabular-nums">
                          {obj.id}
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[10px] text-slate-500">
                          {obj.sub}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: LIVE AI P&L & TELEMETRY */}
        {tab === "telemetry" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left: Simulator & 3-line SDK */}
            <div className="space-y-4 lg:col-span-5">
              <div className="rk-surface space-y-4 rounded-2xl border border-white/[0.08] p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold tracking-tight text-white">
                      Real-Time &lt;5ms Gatekeeper Simulator
                    </h2>
                    <p className="text-xs text-slate-400">
                      Fire live AI calls here or from{" "}
                      <code className="font-mono text-emerald-300">
                        /demo-app
                      </code>{" "}
                      — both emit real Stripe Meter Events.
                    </p>
                  </div>
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 ring-1 ring-inset ring-amber-400/25">
                    <Flame className="h-4 w-4 text-amber-400" />
                  </div>
                </div>

                {activeCustomer ? (
                  <div className="space-y-1 rounded-xl border border-white/[0.07] bg-[#07090f] p-3.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-white">
                        {activeCustomer.name}
                      </span>
                      <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 font-mono text-[11px] font-medium text-indigo-300 ring-1 ring-inset ring-indigo-400/25 tabular-nums">
                        {activeCustomer.creditsBalance.toLocaleString()} credits
                        left
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {activeCustomer.stripeCustomerId} · {activeCustomer.region}{" "}
                      ({activeCustomer.currency.toUpperCase()})
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-200">
                    No active customer yet. Run a live Stripe Checkout from Tab
                    1 or <code className="font-mono underline">/demo-app</code>.
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2">
                  <button
                    onClick={() => void handleSimulateAction("standard")}
                    disabled={!activeCustomer || simActionLoading !== null}
                    className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.02] px-3.5 py-2.5 text-left text-xs transition-all hover:border-indigo-500/50 hover:bg-indigo-500/[0.08] disabled:opacity-50"
                  >
                    <div>
                      <div className="font-medium text-white">
                        Standard AI Call (25 credits)
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">
                        ~$0.25 rev vs $0.045 Shadow COGS (~82% margin)
                      </div>
                    </div>
                    {simActionLoading === "standard" ? (
                      <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
                    ) : (
                      <Play className="h-4 w-4 text-indigo-400" />
                    )}
                  </button>

                  <button
                    onClick={() => void handleSimulateAction("burst")}
                    disabled={!activeCustomer || simActionLoading !== null}
                    className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.02] px-3.5 py-2.5 text-left text-xs transition-all hover:border-cyan-500/50 hover:bg-cyan-500/[0.08] disabled:opacity-50"
                  >
                    <div>
                      <div className="font-medium text-white">
                        10x Batch Burst (250 credits)
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Rapidly burns credits to trigger HTTP 402 Circuit
                        Breaker
                      </div>
                    </div>
                    {simActionLoading === "burst" ? (
                      <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                    ) : (
                      <Zap className="h-4 w-4 text-cyan-400" />
                    )}
                  </button>

                  <button
                    onClick={() => void handleSimulateAction("heavy_reasoning")}
                    disabled={!activeCustomer || simActionLoading !== null}
                    className="flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/[0.06] px-3.5 py-2.5 text-left text-xs transition-all hover:border-amber-400/60 hover:bg-amber-500/[0.12] disabled:opacity-50"
                  >
                    <div>
                      <div className="font-medium text-amber-200">
                        Heavy Reasoning Loop (150 credits · High COGS)
                      </div>
                      <div className="text-[11px] text-amber-300/75">
                        38.4k LLM tokens — triggers RailKit Gross Margin Alert
                      </div>
                    </div>
                    {simActionLoading === "heavy_reasoning" ? (
                      <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                    ) : (
                      <ShieldAlert className="h-4 w-4 text-amber-400" />
                    )}
                  </button>
                </div>
              </div>

              {/* 3-line RailKit SDK Snippet */}
              <div className="rk-surface space-y-3 rounded-2xl border border-white/[0.08] p-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Code2 className="h-4 w-4 text-indigo-400" />
                    3-Line RailKit SDK Drop-In
                  </div>
                  <button
                    onClick={() => void handleCopy(sdkSnippet, "sdk")}
                    className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-all ${
                      copiedKey === "sdk"
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                        : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/20 hover:text-white"
                    }`}
                  >
                    {copiedKey === "sdk" ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedKey === "sdk" ? "Copied!" : "Copy SDK"}
                  </button>
                </div>
                <pre className="overflow-x-auto rounded-xl border border-white/[0.07] bg-[#06080e] p-3.5 font-mono text-[11px] leading-relaxed">
                  <code>
                    <span className="text-violet-400">import</span>{" "}
                    <span className="text-slate-200">{"{ RailKit }"}</span>{" "}
                    <span className="text-violet-400">from</span>{" "}
                    <span className="text-emerald-300">
                      &quot;@railkit/sdk&quot;
                    </span>
                    ;{"\n"}
                    <span className="text-violet-400">const</span>{" "}
                    <span className="text-cyan-300">rk</span>{" "}
                    <span className="text-slate-400">=</span>{" "}
                    <span className="text-violet-400">new</span>{" "}
                    <span className="text-indigo-300">RailKit</span>
                    <span className="text-slate-200">{"({ meter: "}</span>
                    <span className="text-emerald-300">
                      &quot;{meterEventName}&quot;
                    </span>
                    <span className="text-slate-200">{" });"}</span>
                    {"\n"}
                    <span className="text-violet-400">const</span>{" "}
                    <span className="text-cyan-300">gate</span>{" "}
                    <span className="text-slate-400">=</span>{" "}
                    <span className="text-violet-400">await</span>{" "}
                    <span className="text-slate-200">
                      rk.gatekeeper.execute({"{"} customerId, credits:{" "}
                    </span>
                    <span className="text-amber-300">25</span>
                    <span className="text-slate-200">{" });"}</span>{" "}
                    <span className="text-slate-500">
                      {"// <5ms + HTTP 402 + Stripe Meter"}
                    </span>
                  </code>
                </pre>
              </div>
            </div>

            {/* Right: Shadow COGS vs Revenue Comparison + Live Telemetry Feed */}
            <div className="space-y-4 lg:col-span-7">
              {/* Animated Shadow COGS vs. Stripe Metered Revenue Comparison Bar */}
              <div className="rk-surface space-y-3.5 rounded-2xl border border-white/[0.08] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Stripe Metered Revenue vs. Shadow LLM COGS
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Real-time unit economics across every metered inference
                      call
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-slate-300 tabular-nums">
                      Gross Profit:{" "}
                      <strong
                        className={
                          (pnl?.grossProfitUsd ?? 0) >= 0
                            ? "text-emerald-300"
                            : "text-rose-400"
                        }
                      >
                        ${(pnl?.grossProfitUsd ?? 0).toFixed(3)}
                      </strong>
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${marginHealth.badgeClass}`}
                    >
                      {pnl ? `${pnl.grossMarginPercent}%` : "100%"}
                    </span>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {/* Stripe Metered Revenue Bar */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-indigo-300">
                        Stripe Metered Revenue
                      </span>
                      <span className="font-mono font-semibold text-white tabular-nums">
                        ${revUsd.toFixed(3)}
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.05]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-emerald-400 transition-all duration-500 ease-out"
                        style={{ width: `${revBarPct}%` }}
                      />
                    </div>
                  </div>

                  {/* Shadow LLM COGS Bar */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-amber-300">
                        Shadow LLM Token COGS
                      </span>
                      <span className="font-mono font-semibold text-slate-200 tabular-nums">
                        ${cogsUsd.toFixed(3)}
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.05]">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ease-out ${
                          marginHealth.tier === "critical"
                            ? "bg-gradient-to-r from-rose-600 to-rose-400"
                            : marginHealth.tier === "warning"
                            ? "bg-gradient-to-r from-amber-500 to-orange-400"
                            : "bg-gradient-to-r from-cyan-500 to-sky-400"
                        }`}
                        style={{ width: `${cogsBarPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Live Telemetry Feed */}
              <div className="rk-surface space-y-4 rounded-2xl border border-white/[0.08] p-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Terminal className="h-4 w-4 text-emerald-400" />
                    <h2 className="text-base font-semibold tracking-tight text-white">
                      Live Stripe Meter &amp; Gatekeeper Stream
                    </h2>
                  </div>
                  <span className="flex items-center gap-2 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 ring-1 ring-inset ring-emerald-500/20">
                    <span className="relative flex h-2 w-2">
                      <span className="rk-live-ring absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                    </span>
                    Live Stream
                  </span>
                </div>

                {pnl?.marginAlert && (
                  <div className="rk-animate-in rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
                    <strong>
                      Margin Compression Detected ({pnl.grossMarginPercent}%):
                    </strong>{" "}
                    Heavy reasoning loops are consuming high LLM token COGS
                    relative to metered revenue. Consider raising reasoning
                    credit multipliers in Stripe Billing.
                  </div>
                )}

                <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                  {status?.state.events.length ? (
                    status.state.events.map((evt) => (
                      <div
                        key={evt.id}
                        className="rk-animate-in rounded-xl border border-white/[0.06] bg-[#07090f] p-3 text-xs transition hover:border-white/15"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                                evt.status === "blocked_402"
                                  ? "bg-rose-500/20 text-rose-300 ring-1 ring-inset ring-rose-500/30"
                                  : evt.status === "revoked"
                                  ? "bg-amber-500/20 text-amber-300 ring-1 ring-inset ring-amber-500/30"
                                  : evt.status === "allowed"
                                  ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-inset ring-emerald-500/25"
                                  : "bg-indigo-500/15 text-indigo-300 ring-1 ring-inset ring-indigo-500/25"
                              }`}
                            >
                              {evt.status === "blocked_402"
                                ? "HTTP 402"
                                : evt.action}
                            </span>
                            {evt.gatekeeperLatencyMs > 0 && (
                              <span className="font-mono text-[11px] text-cyan-300 tabular-nums">
                                {evt.gatekeeperLatencyMs}ms
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                            {new Date(evt.timestamp).toLocaleTimeString()}
                          </span>
                        </div>
                        <p className="mt-1.5 text-slate-200">{evt.summary}</p>
                        {evt.stripeMeterEventId && (
                          <div className="mt-1 font-mono text-[10px] text-slate-500">
                            stripe.billing.meterEvents.create →{" "}
                            <span className="text-indigo-300">
                              {evt.stripeMeterEventId}
                            </span>
                          </div>
                        )}
                      </div>
                    ))
                  ) : (
                    <div className="py-12 text-center text-xs text-slate-500">
                      No telemetry events yet. Provision a workspace or run an
                      AI call.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: LICENSE KEY VAULT */}
        {tab === "licenses" && (
          <div className="space-y-4">
            <div className="rk-surface space-y-4 rounded-2xl border border-white/[0.08] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold tracking-tight text-white">
                    Cryptographic License Key Vault
                  </h2>
                  <p className="text-xs text-slate-400">
                    Keys minted automatically on Stripe Checkout with 2-device
                    seat caps &amp; instant revocation (including auto-revoke on{" "}
                    <code className="font-mono text-slate-300">
                      charge.refunded
                    </code>
                    ).
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    value={deviceInput}
                    onChange={(e) => setDeviceInput(e.target.value)}
                    placeholder="Device label"
                    className="rounded-xl border border-white/[0.08] bg-[#07090f] px-3 py-1.5 text-xs text-white outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>

              {licenseTestResult && (
                <div className="rk-animate-in rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-2.5 text-xs text-indigo-200">
                  {licenseTestResult}
                </div>
              )}

              {status?.state.licenses.length ? (
                <div className="space-y-3">
                  {status.state.licenses.map((lic) => (
                    <div
                      key={lic.id}
                      className="space-y-3 rounded-xl border border-white/[0.08] bg-[#07090f] p-4 transition hover:border-white/15"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <code className="rounded-lg border border-white/[0.07] bg-white/[0.03] px-2.5 py-1 font-mono text-xs text-emerald-300">
                              {lic.key}
                            </code>
                            <button
                              onClick={() => void handleCopy(lic.key, lic.id)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-all ${
                                copiedKey === lic.id
                                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                                  : "border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/20 hover:text-white"
                              }`}
                            >
                              {copiedKey === lic.id ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-400" />
                                  Copied!
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  Copy
                                </>
                              )}
                            </button>
                            <span
                              className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                                lic.status === "active"
                                  ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-inset ring-emerald-500/25"
                                  : "bg-rose-500/20 text-rose-300 ring-1 ring-inset ring-rose-500/30"
                              }`}
                            >
                              {lic.status}
                            </span>
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                            Customer: {lic.stripeCustomerId} · Devices:{" "}
                            {lic.devices.length}/{lic.maxDevices}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() =>
                              void handleTestDeviceActivation(lic.key)
                            }
                            className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-indigo-400/50 hover:bg-indigo-500/10"
                          >
                            Test Activate Device
                          </button>
                          {lic.status === "active" ? (
                            <button
                              onClick={() =>
                                void handleRevokeOrRestore(lic.id, "revoke")
                              }
                              className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20"
                            >
                              Revoke Key
                            </button>
                          ) : (
                            <button
                              onClick={() =>
                                void handleRevokeOrRestore(lic.id, "restore")
                              }
                              className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20"
                            >
                              Restore Key
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {lic.devices.map((dev) => (
                          <span
                            key={dev.deviceId}
                            className="rounded-lg border border-white/[0.07] bg-white/[0.03] px-2.5 py-1 font-mono text-[11px] text-slate-300"
                          >
                            {dev.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-10 text-center text-xs text-slate-500">
                  No license keys minted yet. Complete a live Stripe Checkout to
                  mint an{" "}
                  <code className="font-mono text-slate-300">rk_live_...</code>{" "}
                  key.
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: TEST CLOCK, INVOICES & TAX NEXUS RADAR */}
        {tab === "billing" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left: Test Clock & Invoice Preview */}
            <div className="space-y-4 lg:col-span-6">
              <div className="rk-surface space-y-4 rounded-2xl border border-white/[0.08] p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold tracking-tight text-white">
                      30-Day Stripe Test Clock &amp; Invoice Preview
                    </h2>
                    <p className="text-xs text-slate-400">
                      Fast-forward billing time live to finalize metered USD
                      invoices with Credit Grant burn-down.
                    </p>
                  </div>
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 ring-1 ring-inset ring-indigo-400/25">
                    <Clock className="h-4 w-4 text-indigo-300" />
                  </div>
                </div>

                {activeCustomer ? (
                  <>
                    <div className="space-y-1 rounded-xl border border-white/[0.07] bg-[#07090f] p-3.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-white">
                          {activeCustomer.name}
                        </span>
                        <span className="font-mono text-[11px] text-cyan-300">
                          {activeCustomer.testClockId || "No Test Clock"}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        Subscription: {activeCustomer.subscriptionId || "Pending"}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => void handleLoadBillingPreview()}
                        disabled={previewLoading}
                        className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-indigo-400/50 hover:bg-white/[0.06]"
                      >
                        {previewLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5" />
                        )}
                        Refresh Stripe Preview
                      </button>

                      <button
                        onClick={() => void handleAdvanceClock()}
                        disabled={clockLoading || !activeCustomer.testClockId}
                        className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-600/25 ring-1 ring-inset ring-white/15 transition hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50"
                      >
                        {clockLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Clock className="h-3.5 w-3.5" />
                        )}
                        Fast-Forward 30 Days (Test Clock)
                      </button>

                      <button
                        onClick={() => void handleOpenPortal()}
                        disabled={portalLoading}
                        className="flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50"
                      >
                        {portalLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ExternalLink className="h-3.5 w-3.5" />
                        )}
                        Open Customer Portal
                      </button>
                    </div>

                    {/* Upcoming Invoice Preview */}
                    {previewData?.invoicePreview && (
                      <div className="rk-animate-in space-y-2 rounded-xl border border-white/[0.07] bg-[#07090f] p-4 text-xs">
                        <div className="flex items-center justify-between font-medium text-slate-300">
                          <span>Upcoming Stripe Invoice Preview</span>
                          <span className="font-mono text-white tabular-nums">
                            {previewData.invoicePreview.currency}{" "}
                            {previewData.invoicePreview.amountDue.toFixed(2)}{" "}
                            due
                          </span>
                        </div>
                        <div className="space-y-1 text-[11px] text-slate-400">
                          {previewData.invoicePreview.lines.map((line, i) => (
                            <div
                              key={i}
                              className="flex justify-between gap-2"
                            >
                              <span className="truncate">
                                {line.description || "Metered Usage"}
                              </span>
                              <span className="font-mono text-slate-200 tabular-nums">
                                {previewData.invoicePreview!.currency}{" "}
                                {line.amount.toFixed(2)}
                              </span>
                            </div>
                          ))}
                        </div>
                        {previewData.creditBalance && (
                          <div className="flex justify-between border-t border-white/[0.08] pt-2 text-[11px] text-emerald-300">
                            <span>Stripe Credit Grant Balance</span>
                            <span className="font-mono tabular-nums">
                              {previewData.creditBalance.currency}{" "}
                              {previewData.creditBalance.availableAmount.toFixed(
                                2
                              )}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Finalized Invoice Card after Test Clock Advance */}
                    {activeCustomer.finalizedInvoice && (
                      <div className="rk-animate-in space-y-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-emerald-200">
                            Finalized Stripe Invoice (
                            {activeCustomer.finalizedInvoice.number ||
                              activeCustomer.finalizedInvoice.id}
                            )
                          </span>
                          <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-emerald-200">
                            {activeCustomer.finalizedInvoice.status}
                          </span>
                        </div>
                        <div className="font-mono text-slate-200 tabular-nums">
                          Total: {activeCustomer.finalizedInvoice.currency}{" "}
                          {activeCustomer.finalizedInvoice.total.toFixed(2)} ·
                          Amount Due: {activeCustomer.finalizedInvoice.currency}{" "}
                          {activeCustomer.finalizedInvoice.amountDue.toFixed(2)}
                        </div>
                        <div className="flex flex-wrap gap-2.5 pt-1">
                          {activeCustomer.finalizedInvoice.hostedInvoiceUrl && (
                            <a
                              href={
                                activeCustomer.finalizedInvoice.hostedInvoiceUrl
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-3 py-1 font-medium text-emerald-200 ring-1 ring-inset ring-emerald-400/30 transition hover:bg-emerald-500/30"
                            >
                              Hosted Invoice Page
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                          <a
                            href={activeCustomer.finalizedInvoice.dashboardUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full bg-indigo-500/20 px-3 py-1 font-medium text-indigo-200 ring-1 ring-inset ring-indigo-400/30 transition hover:bg-indigo-500/30"
                          >
                            View in Stripe Dashboard
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="py-8 text-center text-xs text-slate-500">
                    Complete a live Stripe Checkout first to attach a Test Clock
                    and preview invoices.
                  </div>
                )}
              </div>
            </div>

            {/* Right: US/EU Tax Nexus & India Export Audit */}
            <div className="lg:col-span-6">
              <div className="rk-surface space-y-4 rounded-2xl border border-white/[0.08] p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold tracking-tight text-white">
                      US/EU Tax Nexus Radar &amp; Export Audit
                    </h2>
                    <p className="text-xs text-slate-400">
                      Tracks cumulative global sales against economic nexus
                      thresholds while enforcing India RBI/FEMA export rules.
                    </p>
                  </div>
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/15 ring-1 ring-inset ring-cyan-400/25">
                    <Globe className="h-4 w-4 text-cyan-300" />
                  </div>
                </div>

                <div className="space-y-2.5">
                  {status?.state.nexus.map((row) => {
                    const pct = Math.min(
                      100,
                      (row.currentSalesAmount / row.thresholdAmount) * 100
                    );
                    return (
                      <div
                        key={row.jurisdiction}
                        className="space-y-2 rounded-xl border border-white/[0.07] bg-[#07090f] p-3.5 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <span className="font-medium text-white">
                              {row.label}
                            </span>
                            <span className="ml-2 font-mono text-[10px] text-slate-500">
                              {row.jurisdiction}
                            </span>
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-medium uppercase ${
                              row.status === "domestic"
                                ? "bg-cyan-500/15 text-cyan-300 ring-1 ring-inset ring-cyan-400/25"
                                : row.status === "threshold_reached"
                                ? "bg-rose-500/20 text-rose-300 ring-1 ring-inset ring-rose-500/30"
                                : "bg-emerald-500/15 text-emerald-300 ring-1 ring-inset ring-emerald-500/25"
                            }`}
                          >
                            {row.status}
                          </span>
                        </div>
                        <div className="flex items-center justify-between font-mono text-[11px] text-slate-300 tabular-nums">
                          <span>
                            {row.currency}{" "}
                            {row.currentSalesAmount.toLocaleString()} (
                            {row.transactionCount} txns)
                          </span>
                          <span className="text-slate-500">
                            Threshold: {row.currency}{" "}
                            {row.thresholdAmount.toLocaleString()}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all duration-500"
                            style={{
                              width: `${Math.max(
                                pct,
                                row.transactionCount > 0 ? 4 : 0
                              )}%`,
                            }}
                          />
                        </div>
                        <p className="text-[11px] text-slate-500">{row.note}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
