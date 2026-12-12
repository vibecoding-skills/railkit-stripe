"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AlertTriangle,
  ExternalLink,
  Layers,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { StripeAccountStatus } from "@/lib/types";

interface TopNavProps {
  stripeStatus: StripeAccountStatus | null;
  productName?: string | null;
}

export function TopNav({ stripeStatus, productName }: TopNavProps) {
  const pathname = usePathname();
  const isDemo = pathname?.startsWith("/demo-app");

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-[#07090f]/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Left: Brand & Surface Switcher */}
        <div className="flex items-center gap-4">
          <Link href="/" className="group flex items-center gap-2.5">
            <div className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 via-violet-500 to-emerald-400 shadow-lg shadow-indigo-500/25 ring-1 ring-white/20 transition-transform duration-200 group-hover:scale-105">
              <Layers className="h-4 w-4 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-semibold tracking-tight text-white">
                  RailKit
                </span>
                <span className="rounded-md bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-indigo-300 ring-1 ring-inset ring-indigo-400/25">
                  Stripe OS
                </span>
              </div>
              <p className="text-[11px] leading-none text-slate-400">
                AI-Native Monetization &amp; Global Billing
              </p>
            </div>
          </Link>

          <div className="hidden h-5 w-px bg-white/10 sm:block" />

          {/* Surface Switcher */}
          <nav className="flex items-center rounded-xl bg-white/[0.03] p-1 ring-1 ring-white/[0.08]">
            <Link
              href="/"
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all duration-150 ${
                !isDemo
                  ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/40 ring-1 ring-inset ring-indigo-400/30"
                  : "text-slate-400 hover:text-slate-100"
              }`}
            >
              Founder Dashboard
            </Link>
            <div className="flex items-center">
              <Link
                href="/demo-app"
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all duration-150 ${
                  isDemo
                    ? "bg-emerald-600 text-white shadow-sm shadow-emerald-600/40 ring-1 ring-inset ring-emerald-400/30"
                    : "text-slate-400 hover:text-slate-100"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{productName ? `${productName} (Live App)` : "Live Client App"}</span>
              </Link>
              <a
                href="/demo-app"
                target="_blank"
                rel="noopener noreferrer"
                title="Open Live Client App in new tab (side-by-side demo)"
                className="ml-0.5 rounded-lg p-1.5 text-slate-500 transition hover:bg-white/[0.06] hover:text-slate-200"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </nav>
        </div>

        {/* Right: Stripe Sandbox Status Pill */}
        <div className="flex items-center gap-2">
          {stripeStatus?.connected ? (
            <div className="flex flex-wrap items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/[0.08] px-3 py-1.5 text-xs shadow-sm shadow-emerald-950/40">
              <span className="flex items-center gap-2 font-mono text-[11px] font-medium text-emerald-300 tabular-nums">
                <span className="relative flex h-2 w-2">
                  <span className="rk-live-ring absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                </span>
                {stripeStatus.accountId}
              </span>
              <span className="text-white/15">·</span>
              <span className="text-[11px] font-medium text-slate-300">
                {stripeStatus.livemode ? "Live" : "Sandbox"} ({stripeStatus.country})
              </span>
              {stripeStatus.exportGuardrailsActive && (
                <>
                  <span className="hidden text-white/15 sm:inline">·</span>
                  <span className="hidden items-center gap-1 rounded-full bg-cyan-500/10 px-2 py-0.5 text-[10px] font-medium text-cyan-300 ring-1 ring-inset ring-cyan-400/20 sm:inline-flex">
                    <ShieldCheck className="h-3 w-3" />
                    Export Guardrails ON
                  </span>
                </>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>
                {stripeStatus?.configured
                  ? "Stripe connection error — check .env.local"
                  : "Add STRIPE_SECRET_KEY to .env.local"}
              </span>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
