"use client";

import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Info,
  Loader2,
  Lock,
  RotateCw,
  X,
} from "lucide-react";
import type { PublicProject as Project, ProjectCustomer } from "@/lib/types";
import type { PriceQuote } from "@/lib/pricing";
import { COUNTRY_CHOICES, guessCountry } from "@/lib/guessCountry";

type CreditPack = Project["packs"][number];
import { getRemainingCredits } from "@/lib/credits";

interface HostedPortalProps {
  project: Project;
  initialUserId?: string;
  initialEmail?: string;
  initialSessionId?: string;
  initialCanceled?: boolean;
  /** Validated `?return=` URL (empty if absent or not allowed). Sent to checkout. */
  returnUrl?: string;
  /** Where "Continue to <site>" points: the validated return URL or the website. */
  continueUrl?: string;
}

interface VerifyResponse {
  verified?: boolean;
  alreadyFulfilled?: boolean;
  packName?: string;
  creditsGrantedNow?: number;
  amountPaid?: number;
  currency?: string;
  customer?: ProjectCustomer;
  error?: string;
  message?: string;
}

interface BalanceResponse {
  remainingCredits: number;
}

interface Receipt {
  packName: string;
  creditsAdded: number;
  amountLabel: string | null;
  newBalance: number;
  licenseKey: string;
  email: string;
  userId: string;
}

type Phase = "purchase" | "verifying" | "verify-error" | "success";
type CurrencyCode = string;

const VERIFY_INTERVAL_MS = 2000;
const VERIFY_MAX_ATTEMPTS = 10;

const LOCALE_BY_CURRENCY: Record<string, string> = { INR: "en-IN" };

const numberFormat = new Intl.NumberFormat("en-US");

function formatCredits(value: number): string {
  return numberFormat.format(value);
}

function formatMoney(amount: number, currency: string): string {
  const code = currency.toUpperCase();
  const locale = LOCALE_BY_CURRENCY[code] ?? "en-US";
  const digits = Number.isInteger(amount) ? 0 : 2;
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(amount);
  } catch {
    return `${code} ${amount.toFixed(digits)}`;
  }
}

/** Price of a pack for the current quote (falls back to USD list price while loading). */
function packPrice(
  pack: CreditPack,
  q: PriceQuote | null
): { amount: number; currency: CurrencyCode; original?: number } {
  const p = q?.packs.find((x) => x.id === pack.id);
  if (!p) return { amount: pack.priceUsd, currency: "USD" };
  return {
    amount: p.finalAmount,
    currency: p.currency.toUpperCase(),
    original: p.finalAmount < p.amount ? p.amount : undefined,
  };
}

function listPriceIn(pack: CreditPack, currency: string): { amount: number; currency: string } {
  const c = currency.toLowerCase();
  const amount = pack.prices?.[c];
  return amount != null ? { amount, currency: c.toUpperCase() } : { amount: pack.priceUsd, currency: "USD" };
}

function buildReceipt(project: Project, data: VerifyResponse, customer: ProjectCustomer): Receipt {
  const packName = data.packName ?? "Credit pack";
  let amountLabel: string | null = null;
  if (typeof data.amountPaid === "number" && data.currency) {
    amountLabel = formatMoney(data.amountPaid, data.currency);
  } else {
    // Re-opened receipt (already fulfilled): the API omits the amount, so show
    // the pack's list price in the buyer's currency instead.
    const pack = project.packs.find((p) => p.name === packName);
    if (pack) {
      const price = listPriceIn(pack, customer.currency);
      amountLabel = formatMoney(price.amount, price.currency);
    }
  }
  return {
    packName,
    creditsAdded: data.creditsGrantedNow ?? 0,
    amountLabel,
    newBalance: getRemainingCredits(customer),
    licenseKey: customer.licenseKey,
    email: customer.email,
    userId: customer.externalUserId,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function BrandMark({ project, size = "md" }: { project: Project; size?: "md" | "lg" }) {
  const [failed, setFailed] = useState(!project.faviconUrl);
  const box = size === "lg" ? "h-12 w-12 rounded-xl" : "h-10 w-10 rounded-lg";
  if (failed) {
    return (
      <span
        aria-hidden="true"
        className={`${box} inline-flex shrink-0 items-center justify-center bg-slate-900 text-base font-semibold text-white`}
      >
        {project.name.trim().charAt(0).toUpperCase() || "?"}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={project.faviconUrl}
      alt=""
      aria-hidden="true"
      onError={() => setFailed(true)}
      className={`${box} shrink-0 border border-slate-200 bg-white object-contain p-1.5`}
    />
  );
}

export default function HostedPortal({
  project,
  initialUserId = "",
  initialEmail = "",
  initialSessionId = "",
  initialCanceled = false,
  returnUrl = "",
  continueUrl,
}: HostedPortalProps) {
  const continueHref = continueUrl || project.websiteUrl;
  const emailInputId = useId();
  const emailHintId = useId();

  const [phase, setPhase] = useState<Phase>(initialSessionId ? "verifying" : "purchase");
  const [country, setCountry] = useState<string>("");
  const [currency, setCurrency] = useState<string>("");
  const [priceQuote, setPriceQuote] = useState<PriceQuote | null>(null);
  const [autoTopUp, setAutoTopUp] = useState(false);
  useEffect(() => {
    setCountry((c) => c || guessCountry());
  }, []);
  useEffect(() => {
    if (!country) return;
    let alive = true;
    fetch(
      `/api/v1/prices?projectSlug=${encodeURIComponent(project.slug)}&country=${encodeURIComponent(country)}${
        currency ? `&currency=${encodeURIComponent(currency)}` : ""
      }`,
      { cache: "no-store" }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((q: PriceQuote | null) => {
        if (alive && q) setPriceQuote(q);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [project.slug, country, currency]);
  const [selectedPackId, setSelectedPackId] = useState<string>(
    project.packs[1]?.id ?? project.packs[0]?.id ?? ""
  );
  // After a Stripe redirect the buyer is resolved from the session.
  const [userId, setUserId] = useState(initialSessionId ? "" : initialUserId.trim());
  const [knownEmail, setKnownEmail] = useState(initialEmail.trim());
  const [email, setEmail] = useState(initialEmail.trim());
  const [balance, setBalance] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [showCanceled, setShowCanceled] = useState(initialCanceled);
  const [verifyNonce, setVerifyNonce] = useState(0);
  const [verifyError, setVerifyError] = useState<{ title: string; message: string } | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [copied, setCopied] = useState(false);

  const creditUnit = project.creditUnitName || "credits";
  const selectedPlan = priceQuote?.plans?.find((p) => p.id === selectedPackId) ?? null;
  const selectedPack = project.packs.find((p) => p.id === selectedPackId) ?? project.packs[0];
  const selectedPrice = selectedPack
    ? selectedPlan
      ? { amount: selectedPlan.finalAmount, currency: selectedPlan.currency.toUpperCase() }
      : packPrice(selectedPack, priceQuote)
    : null;
  const emailRequired = !userId;

  const fetchBalance = useCallback(
    async (uid: string) => {
      try {
        const res = await fetch(
          `/api/v1/balance?projectSlug=${encodeURIComponent(
            project.slug
          )}&userId=${encodeURIComponent(uid)}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as BalanceResponse;
        if (typeof data.remainingCredits === "number") setBalance(data.remainingCredits);
      } catch {
        // Balance is informational only; ignore transient failures.
      }
    },
    [project.slug]
  );

  useEffect(() => {
    if (userId) void fetchBalance(userId);
  }, [fetchBalance, userId]);

  // Confirm the Stripe Checkout session. The API is idempotent: reloading the
  // receipt never grants credits twice. 202 means "not paid yet" -> poll.
  useEffect(() => {
    if (!initialSessionId) return;
    let active = true;
    (async () => {
      for (let attempt = 0; attempt < VERIFY_MAX_ATTEMPTS; attempt++) {
        try {
          const res = await fetch(
            `/api/checkout/verify?session_id=${encodeURIComponent(initialSessionId)}&project=${encodeURIComponent(project.slug)}`,
            { cache: "no-store" }
          );
          const data = (await res.json().catch(() => ({}))) as VerifyResponse;
          if (!active) return;
          if (res.ok && data.verified && data.customer) {
            setReceipt(buildReceipt(project, data, data.customer));
            setPhase("success");
            return;
          }
          if (res.status !== 202) {
            setVerifyError({
              title: "We couldn't confirm your payment",
              message:
                "If you were charged, your credits will be added once the payment is confirmed. Try again, or contact the website's support with your receipt email.",
            });
            setPhase("verify-error");
            return;
          }
        } catch {
          if (!active) return;
          // Network hiccup: keep retrying.
        }
        await sleep(VERIFY_INTERVAL_MS);
        if (!active) return;
      }
      setVerifyError({
        title: "We're still confirming your payment",
        message:
          "This is taking longer than usual. If you completed checkout, your credits will be added shortly.",
      });
      setPhase("verify-error");
    })();
    return () => {
      active = false;
    };
  }, [initialSessionId, verifyNonce, project]);

  function retryVerify() {
    setVerifyError(null);
    setPhase("verifying");
    setVerifyNonce((n) => n + 1);
  }

  function startNewPurchase() {
    if (receipt) {
      setUserId(receipt.userId);
      setKnownEmail(receipt.email);
      setEmail(receipt.email);
      setBalance(receipt.newBalance);
    }
    setCheckoutError(null);
    setShowCanceled(false);
    setPhase("purchase");
    const params = new URLSearchParams();
    const uid = receipt?.userId || userId;
    if (uid) params.set("user", uid);
    if (returnUrl) params.set("return", returnUrl);
    const qs = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
  }

  async function handleCheckout(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedPack) return;
    const trimmedEmail = email.trim();
    if (emailRequired && !trimmedEmail) {
      setCheckoutError("Enter your email to continue.");
      return;
    }
    setCheckoutError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectSlug: project.slug,
          packId: selectedPack.id,
          planId: selectedPlan?.id,
          country,
          currency: priceQuote?.currency,
          autoTopUpBelow:
            autoTopUp && priceQuote?.autoTopUpAvailable ? Math.max(1, Math.round(selectedPack.credits * 0.1)) : undefined,
          userId: userId || trimmedEmail,
          email: trimmedEmail || undefined,
          returnUrl: returnUrl || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setCheckoutError("We couldn't start checkout. Please try again in a moment.");
        setSubmitting(false);
        return;
      }
      window.location.assign(data.url);
    } catch {
      setCheckoutError("Network error. Check your connection and try again.");
      setSubmitting(false);
    }
  }

  async function copyLicense(key: string) {
    try {
      await navigator.clipboard.writeText(key);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }


  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 antialiased">
      <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col px-4 py-8 sm:py-14">
        {/* Merchant header */}
        <header className="mb-6 flex items-center gap-3">
          <BrandMark project={project} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-semibold leading-tight">{project.name}</p>
            <p className="truncate text-sm text-slate-500">{project.domain}</p>
          </div>
          {phase === "purchase" && (
            <a
              href={continueHref}
              className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-sm text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back
            </a>
          )}
        </header>

        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          {phase === "verifying" && (
            <div className="flex flex-col items-center px-6 py-14 text-center" role="status" aria-live="polite">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-600" aria-hidden="true" />
              <h1 className="mt-4 text-lg font-semibold">Confirming your payment…</h1>
              <p className="mt-1 text-sm text-slate-600">This usually takes a few seconds. Please don&apos;t close this page.</p>
            </div>
          )}

          {phase === "verify-error" && (
            <div className="flex flex-col items-center px-6 py-12 text-center" role="alert">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-50">
                <AlertCircle className="h-6 w-6 text-amber-600" aria-hidden="true" />
              </span>
              <h1 className="mt-4 text-lg font-semibold">{verifyError?.title ?? "Something went wrong"}</h1>
              <p className="mt-1 max-w-sm text-sm text-slate-600">{verifyError?.message}</p>
              <div className="mt-6 flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                <button
                  type="button"
                  onClick={retryVerify}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                >
                  <RotateCw className="h-4 w-4" aria-hidden="true" />
                  Try again
                </button>
                <a
                  href={continueHref}
                  className="inline-flex items-center justify-center rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                >
                  Return to {project.name}
                </a>
              </div>
            </div>
          )}

          {phase === "success" && receipt && (
            <div className="px-6 py-8 sm:px-8">
              <div className="flex flex-col items-center text-center" role="status" aria-live="polite">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50">
                  <CheckCircle2 className="h-7 w-7 text-emerald-600" aria-hidden="true" />
                </span>
                <h1 className="mt-4 text-xl font-semibold tracking-tight">Payment successful</h1>
                <p className="mt-1 text-sm text-slate-600">
                  {formatCredits(receipt.creditsAdded)} {creditUnit} have been added to your account.
                </p>
              </div>

              <dl className="mt-7 divide-y divide-slate-100 rounded-xl border border-slate-200 text-sm">
                <div className="flex items-center justify-between gap-4 px-4 py-3">
                  <dt className="text-slate-600">{receipt.packName}</dt>
                  <dd className="font-medium tabular-nums">+{formatCredits(receipt.creditsAdded)} {creditUnit}</dd>
                </div>
                {receipt.amountLabel && (
                  <div className="flex items-center justify-between gap-4 px-4 py-3">
                    <dt className="text-slate-600">Amount paid</dt>
                    <dd className="font-medium tabular-nums">{receipt.amountLabel}</dd>
                  </div>
                )}
                <div className="flex items-center justify-between gap-4 px-4 py-3">
                  <dt className="text-slate-600">New balance</dt>
                  <dd className="font-semibold tabular-nums">{formatCredits(receipt.newBalance)} {creditUnit}</dd>
                </div>
                {receipt.email && (
                  <div className="flex items-center justify-between gap-4 px-4 py-3">
                    <dt className="text-slate-600">Account</dt>
                    <dd className="min-w-0 truncate font-medium">{receipt.email}</dd>
                  </div>
                )}
              </dl>

              {receipt.licenseKey && (
                <div className="mt-5">
                  <p className="text-sm font-medium text-slate-900">License key</p>
                  <p className="mt-0.5 text-xs text-slate-500">Keep this private. You may need it to use your {creditUnit} with {project.name}.</p>
                  <div className="mt-2 flex items-stretch overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                    <code className="min-w-0 flex-1 select-all overflow-x-auto whitespace-nowrap px-3 py-2.5 font-mono text-xs text-slate-800 sm:text-sm">
                      {receipt.licenseKey}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyLicense(receipt.licenseKey)}
                      className="inline-flex shrink-0 items-center gap-1.5 border-l border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600"
                      aria-label={copied ? "License key copied" : "Copy license key"}
                    >
                      {copied ? (
                        <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                      ) : (
                        <Copy className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="mt-7 flex flex-col gap-2">
                <a
                  href={continueHref}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                >
                  Continue to {project.name}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={startNewPurchase}
                  className="inline-flex w-full items-center justify-center rounded-lg px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                >
                  Buy more {creditUnit}
                </button>
              </div>
            </div>
          )}

          {phase === "purchase" && (
            <form onSubmit={handleCheckout} className="px-5 py-6 sm:px-8 sm:py-8">
              <h1 className="text-xl font-semibold tracking-tight">Buy {creditUnit}</h1>
              {project.description && (
                <p className="mt-1 line-clamp-2 text-sm text-slate-600">{project.description}</p>
              )}

              {userId && (
                <div className="mt-5 flex items-center justify-between rounded-lg bg-slate-50 px-4 py-3 text-sm">
                  <span className="text-slate-600">Current balance</span>
                  <span className="font-semibold tabular-nums">
                    {balance === null ? (
                      <span className="text-slate-400">—</span>
                    ) : (
                      `${formatCredits(balance)} ${creditUnit}`
                    )}
                  </span>
                </div>
              )}

              {showCanceled && (
                <div className="mt-5 flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700" role="status">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                  <p className="flex-1">Payment canceled — no charge was made.</p>
                  <button
                    type="button"
                    onClick={() => setShowCanceled(false)}
                    className="-m-1 rounded p-1 text-slate-500 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600"
                    aria-label="Dismiss"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}

              {/* Country */}
              <div className="mt-6 flex items-center justify-between gap-3">
                <label htmlFor="rk-country" className="text-sm font-medium text-slate-900">
                  Buying from
                </label>
                <select
                  id="rk-country"
                  value={country}
                  onChange={(e) => {
                    setCountry(e.target.value);
                    setCurrency("");
                  }}
                  className="max-w-[60%] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                >
                  {!COUNTRY_CHOICES.some(([c]) => c === country) && country && <option value={country}>{country}</option>}
                  {COUNTRY_CHOICES.map(([code, label]) => (
                    <option key={code} value={code}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Currency */}
              <div className="mt-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">Currency</p>
                  {priceQuote?.region ? (
                    <p className="mt-0.5 text-xs text-emerald-700">
                      Regional pricing for {priceQuote.region.name}: {priceQuote.region.percentOff}% off, applied automatically.
                    </p>
                  ) : (
                    <p className="mt-0.5 text-xs text-slate-500">Prices shown in your local currency.</p>
                  )}
                </div>
                <select
                  aria-label="Currency"
                  value={priceQuote?.currency ?? ""}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-900"
                >
                  {(priceQuote?.currencies ?? ["usd"])
                    .filter((c) => priceQuote?.country !== "IN" || c === "inr")
                    .map((c) => (
                      <option key={c} value={c}>
                        {c.toUpperCase()}
                      </option>
                    ))}
                </select>
              </div>

              {/* Plans */}
              {(priceQuote?.plans?.length ?? 0) > 0 && (
                <fieldset className="mt-6">
                  <legend className="text-sm font-medium text-slate-900">Monthly plans</legend>
                  <div className="mt-2 space-y-2">
                    {priceQuote!.plans.map((pl) => (
                      <label
                        key={pl.id}
                        className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-4 py-3.5 transition hover:border-slate-300 has-[input:checked]:border-indigo-600 has-[input:checked]:bg-indigo-50/40 has-[input:checked]:ring-1 has-[input:checked]:ring-indigo-600"
                      >
                        <input
                          type="radio"
                          name="pack"
                          value={pl.id}
                          checked={selectedPackId === pl.id}
                          onChange={() => setSelectedPackId(pl.id)}
                          className="h-4 w-4 shrink-0 accent-indigo-600"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-slate-900">{pl.name}</span>
                          <span className="block text-sm text-slate-600 tabular-nums">
                            {formatCredits(pl.monthlyCredits)} {creditUnit} every month
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-base font-semibold tabular-nums">
                            {formatMoney(pl.finalAmount, pl.currency)}
                            <span className="text-xs font-normal text-slate-500">/mo</span>
                          </span>
                          {pl.finalAmount < pl.amount && (
                            <span className="block text-xs text-slate-400 line-through tabular-nums">
                              {formatMoney(pl.amount, pl.currency)}
                            </span>
                          )}
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}

              {/* Packs */}
              <fieldset className="mt-6">
                <legend className="text-sm font-medium text-slate-900">Choose a pack</legend>
                <div className="mt-2 space-y-2">
                  {project.packs.map((pack, idx) => {
                    const price = packPrice(pack, priceQuote);
                    const popular = idx === 1 && project.packs.length > 2;
                    return (
                      <label
                        key={pack.id}
                        className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-4 py-3.5 transition hover:border-slate-300 has-[input:checked]:border-indigo-600 has-[input:checked]:bg-indigo-50/40 has-[input:checked]:ring-1 has-[input:checked]:ring-indigo-600 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-indigo-600"
                      >
                        <input
                          type="radio"
                          name="pack"
                          value={pack.id}
                          checked={selectedPackId === pack.id}
                          onChange={() => setSelectedPackId(pack.id)}
                          className="h-4 w-4 shrink-0 accent-indigo-600"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="text-sm font-semibold text-slate-900">{pack.name}</span>
                            {popular && (
                              <span className="rounded-full bg-indigo-100 px-2 py-px text-[11px] font-medium text-indigo-700">
                                Most popular
                              </span>
                            )}
                          </span>
                          <span className="block text-sm text-slate-600 tabular-nums">
                            {formatCredits(pack.credits)} {creditUnit}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-base font-semibold tabular-nums">
                            {formatMoney(price.amount, price.currency)}
                          </span>
                          {price.original !== undefined && (
                            <span className="block text-xs text-slate-400 line-through tabular-nums">
                              <span className="sr-only">Was </span>
                              {formatMoney(price.original, price.currency)}
                            </span>
                          )}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {/* Email */}
              {!knownEmail && (
                <div className="mt-6">
                  <label htmlFor={emailInputId} className="block text-sm font-medium text-slate-900">
                    Email{" "}
                    {!emailRequired && <span className="font-normal text-slate-500">(optional)</span>}
                  </label>
                  <input
                    id={emailInputId}
                    type="email"
                    autoComplete="email"
                    inputMode="email"
                    required={emailRequired}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    aria-describedby={emailHintId}
                    className="mt-2 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                  />
                  <p id={emailHintId} className="mt-1.5 text-xs text-slate-500">
                    {emailRequired
                      ? `Your ${creditUnit} and receipt are linked to this email.`
                      : "We'll send your receipt here."}
                  </p>
                </div>
              )}

              {priceQuote?.autoTopUpAvailable ? (
                <label className="mt-5 flex cursor-pointer items-start gap-2.5 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={autoTopUp}
                    onChange={(e) => setAutoTopUp(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-indigo-600"
                  />
                  <span>
                    <span className="font-medium text-slate-900">Auto top-up.</span> Save my card and buy this pack again
                    when my balance drops below {selectedPack ? formatCredits(Math.max(1, Math.round(selectedPack.credits * 0.1))) : "10%"}{" "}
                    {creditUnit}. Turn off any time.
                  </span>
                </label>
              ) : priceQuote?.currency === "inr" ? (
                <p className="mt-5 text-xs text-slate-500">
                  Auto top-up isn&apos;t offered for INR payments: Indian cards need an RBI e-mandate for saved-card charges.
                </p>
              ) : null}

              {checkoutError && (
                <div className="mt-5 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <p>{checkoutError}</p>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !selectedPack}
                className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Redirecting to secure checkout…
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4" aria-hidden="true" />
                    {selectedPrice ? `Pay ${formatMoney(selectedPrice.amount, selectedPrice.currency)}` : "Pay"}
                  </>
                )}
              </button>
              <p className="mt-3 text-center text-xs text-slate-500">
                One-time payment. You&apos;ll complete it securely on Stripe.
              </p>
            </form>
          )}
        </section>

        <footer className="mt-auto pt-8 text-center text-xs text-slate-500">
          <p className="inline-flex items-center gap-1.5">
            <Lock className="h-3 w-3" aria-hidden="true" />
            Powered by{" "}
            <a href="/" className="font-medium text-slate-700 hover:text-slate-900 hover:underline">
              Tokentill
            </a>
            <span aria-hidden="true">·</span>
            Payments by Stripe
          </p>
        </footer>
      </main>
    </div>
  );
}
