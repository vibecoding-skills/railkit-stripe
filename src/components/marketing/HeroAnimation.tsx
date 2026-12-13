"use client";

import { useEffect, useState } from "react";
import { Check, Coins, CreditCard, Lock, Radio, Sparkles, Zap } from "lucide-react";

/*
 * Looping illustration of how one AI request becomes revenue.
 * All values below are illustrative, not live metrics.
 */

const PACK_CREDITS = 600;

const REQUESTS = [
  { model: "gpt-4o-mini", tokensIn: "1,240", tokensOut: "380", credits: 212 },
  { model: "gemini-2.5-flash", tokensIn: "860", tokensOut: "512", credits: 196 },
  { model: "claude-haiku", tokensIn: "2,010", tokensOut: "240", credits: 192 },
] as const;

const CURRENCIES = ["¥1,612", "€9.24", "R$40.16", "₹554.40", "$10.00"] as const;

type Banner = "none" | "blocked" | "checkout" | "paid";

type Frame = {
  req: number; // index into REQUESTS, or -1 for the blocked request
  stage: number; // 0 = nothing yet, 1..4 = stages reached
  balance: number;
  banner: Banner;
};

function buildFrames(): Frame[] {
  const frames: Frame[] = [];
  let balance = PACK_CREDITS;
  REQUESTS.forEach((r, i) => {
    frames.push({ req: i, stage: 1, balance, banner: "none" });
    frames.push({ req: i, stage: 2, balance, banner: "none" });
    balance -= r.credits;
    frames.push({ req: i, stage: 3, balance, banner: "none" });
    frames.push({ req: i, stage: 4, balance, banner: "none" });
  });
  frames.push({ req: -1, stage: 1, balance: 0, banner: "blocked" });
  frames.push({ req: -1, stage: 1, balance: 0, banner: "blocked" });
  frames.push({ req: -1, stage: 1, balance: 0, banner: "checkout" });
  frames.push({ req: -1, stage: 1, balance: 0, banner: "checkout" });
  frames.push({ req: -1, stage: 1, balance: PACK_CREDITS, banner: "paid" });
  frames.push({ req: -1, stage: 1, balance: PACK_CREDITS, banner: "paid" });
  return frames;
}

const FRAMES = buildFrames();
const TICK_MS = 1100;

// Static state for prefers-reduced-motion: one request fully processed.
const STATIC_FRAME: Frame = { req: 0, stage: 4, balance: PACK_CREDITS - REQUESTS[0].credits, banner: "none" };

export function HeroAnimation() {
  const [tick, setTick] = useState(0);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (reduced) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") setTick((t) => t + 1);
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [reduced]);

  const frame = reduced ? STATIC_FRAME : FRAMES[tick % FRAMES.length];
  const cycle = Math.floor(tick / FRAMES.length);
  const currency = CURRENCIES[cycle % CURRENCIES.length];
  const blocked = frame.req === -1;
  const req = blocked ? null : REQUESTS[frame.req];
  const pct = Math.max(0, Math.min(100, (frame.balance / PACK_CREDITS) * 100));
  const low = pct < 15;

  const stages = [
    {
      icon: Zap,
      title: "AI request arrives",
      value: blocked ? "Balance is 0: blocked before the model call" : `${req!.model} · balance checked`,
      tone: blocked ? "bad" : "ok",
    },
    {
      icon: Sparkles,
      title: "Tokens counted",
      value: req ? `${req.tokensIn} in · ${req.tokensOut} out` : "Skipped",
    },
    {
      icon: Coins,
      title: "Priced at your margin",
      value: req ? `−${req.credits} credits` : "Skipped",
    },
    {
      icon: Radio,
      title: "Meter event → Stripe",
      value: req ? "Reported to Billing Meter" : "Skipped",
    },
  ];

  return (
    <div className="relative">
      <p className="sr-only">
        Illustration: an AI request has its balance checked, tokens counted, is priced at your margin and
        reported to Stripe as a meter event. When credits run out the request gets HTTP 402 and the user buys a
        credit pack through Stripe Checkout in their own currency.
      </p>
      <div
        aria-hidden="true"
        className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-[0_30px_80px_-30px_rgba(24,24,27,0.35)] sm:p-6"
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
            <span className="relative flex h-2 w-2">
              <span className="tt-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            <span className="font-mono">yourapp.com/api/chat</span>
          </div>
          <span className="rounded-full border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            Illustration
          </span>
        </div>

        {/* Pipeline */}
        <ol className="mt-4 space-y-2">
          {stages.map((s, i) => {
            const n = i + 1;
            const skipped = blocked && n > 1;
            const reached = !skipped && frame.stage >= n;
            const active = !skipped && frame.stage === n;
            const bad = s.tone === "bad" && reached;
            const isMeter = n === 4;
            return (
              <li
                key={s.title}
                className={`flex items-center gap-3 rounded-xl border p-2.5 transition-colors duration-300 ${
                  bad
                    ? "border-rose-200 bg-rose-50/70"
                    : active
                      ? "border-indigo-200 bg-indigo-50/60"
                      : reached
                        ? "border-zinc-200 bg-white"
                        : "border-zinc-200/70 bg-zinc-50/60"
                }`}
              >
                <span
                  className={`flex h-7 w-7 flex-none items-center justify-center rounded-lg transition-colors duration-300 ${
                    bad
                      ? "bg-rose-500 text-white"
                      : reached
                        ? n === 4
                          ? "bg-violet-600 text-white"
                          : "bg-indigo-600 text-white"
                        : "bg-zinc-200 text-zinc-400"
                  }`}
                >
                  {bad ? <Lock className="h-3.5 w-3.5" /> : <s.icon className="h-3.5 w-3.5" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-sm font-medium ${reached ? "text-zinc-900" : "text-zinc-400"}`}>
                    {s.title}
                  </span>
                  <span
                    key={`${cycle}-${frame.req}-${reached}`}
                    className={`block truncate font-mono text-[11px] ${
                      bad ? "text-rose-600" : reached ? "tt-pop text-zinc-500" : "text-zinc-300"
                    }`}
                  >
                    {reached || skipped ? s.value : "…"}
                  </span>
                </span>
                {isMeter && reached && (
                  <span className="tt-meter flex-none rounded-full bg-violet-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                    Stripe
                  </span>
                )}
                {!isMeter && reached && !bad && !active && (
                  <Check className="h-4 w-4 flex-none text-emerald-500" />
                )}
              </li>
            );
          })}
        </ol>

        {/* Balance */}
        <div className="mt-4 rounded-xl border border-zinc-200 p-3">
          <div className="flex items-baseline justify-between text-xs">
            <span className="font-medium text-zinc-600">User balance</span>
            <span className={`font-mono tabular-nums ${frame.balance === 0 ? "text-rose-600" : "text-zinc-900"}`}>
              {frame.balance} / {PACK_CREDITS} credits
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-100">
            <div
              className={`h-full rounded-full transition-[width] duration-700 ease-out ${
                low ? "bg-rose-500" : "bg-gradient-to-r from-indigo-600 to-violet-500"
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {/* Out of credits → checkout */}
        <div className="mt-3 h-12">
          {frame.banner === "none" && (
            <div className="flex h-full items-center justify-between rounded-xl border border-dashed border-zinc-200 px-4 text-xs text-zinc-400">
              <span>Credits deducted per request</span>
              <span className="font-mono">cost + margin</span>
            </div>
          )}
          {frame.banner === "blocked" && (
            <div className="tt-pop flex h-full items-center justify-between rounded-xl bg-zinc-900 px-4 text-sm text-white">
              <span>Out of credits</span>
              <span className="rounded-md bg-white/10 px-2 py-0.5 font-mono text-xs">HTTP 402 → Buy credits</span>
            </div>
          )}
          {frame.banner === "checkout" && (
            <div className="tt-pop flex h-full items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50 px-4 text-sm">
              <span className="flex items-center gap-2 font-medium text-indigo-900">
                <CreditCard className="h-4 w-4 text-indigo-600" />
                Stripe Checkout
              </span>
              <span className="flex items-center gap-2">
                <span className="font-mono text-xs text-indigo-700">{PACK_CREDITS} credits</span>
                <span className="rounded-md bg-white px-2 py-0.5 font-mono text-xs font-semibold text-zinc-900 shadow-sm ring-1 ring-indigo-100">
                  {currency}
                </span>
              </span>
            </div>
          )}
          {frame.banner === "paid" && (
            <div className="tt-pop flex h-full items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-sm">
              <span className="flex items-center gap-2 font-medium text-emerald-800">
                <Check className="h-4 w-4" />
                Paid {currency}
              </span>
              <span className="font-mono text-xs text-emerald-700">+{PACK_CREDITS} credits</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
