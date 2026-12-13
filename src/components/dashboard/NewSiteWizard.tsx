"use client";

import { ArrowLeft, Check, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Alert, Button, Card, Input, Label } from "@/components/ui/primitives";
import { AddModel } from "@/components/dashboard/AddModel";
import {
  AI_MODELS,
  buildCreditPacks,
  computeModelRateCard,
  DEFAULT_MODEL_IDS,
  listPrice,
  SUGGESTED_CREDIT_PRICE_USD,
  SUGGESTED_PACK_PRICES_USD,
  valueTokens,
  type ModelPrice,
} from "@/lib/models";
import type { FxRates } from "@/lib/types";

const initialPrices = (): Record<string, ModelPrice> =>
  Object.fromEntries(AI_MODELS.map((m) => [m.id, listPrice(m.id)!]));

interface SitePreview {
  websiteUrl: string;
  domain: string;
  name: string;
  description: string;
  faviconUrl: string;
  scrapedLive: boolean;
}

const STEPS = ["Website", "Pricing", "Review"] as const;

export function NewSiteWizard() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [url, setUrl] = useState("");
  const [site, setSite] = useState<SitePreview | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [models, setModels] = useState<string[]>([...DEFAULT_MODEL_IDS]);
  const [margin, setMargin] = useState(75);
  const [ppp, setPpp] = useState(40);
  const [unit, setUnit] = useState("Credits");
  const [prices, setPrices] = useState<Record<string, ModelPrice>>(initialPrices);
  const [per1000, setPer1000] = useState(String(SUGGESTED_CREDIT_PRICE_USD * 1000));
  const [packUsd, setPackUsd] = useState(SUGGESTED_PACK_PRICES_USD.map(String));
  const [fx, setFx] = useState<FxRates | null>(null);
  const [fxError, setFxError] = useState<string | null>(null);
  const [ownStripe, setOwnStripe] = useState(false);
  const [stripeKey, setStripeKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const creditPriceUsd = Number(per1000) / 1000;
  const packNums = packUsd.map(Number);
  const pricingValid =
    creditPriceUsd > 0 &&
    creditPriceUsd <= 1 &&
    packNums.every((p) => p >= 1 && p <= 10000) &&
    packNums[0] < packNums[1] &&
    packNums[1] < packNums[2] &&
    models.every((id) => prices[id] && prices[id].inputPer1MUsd >= 0 && prices[id].outputPer1MUsd >= 0);

  useEffect(() => {
    if (step < 1 || fx) return;
    fetch("/api/fx")
      .then(async (r) => {
        const d = (await r.json()) as { fx?: FxRates; error?: string };
        if (r.ok && d.fx) setFx(d.fx);
        else setFxError(d.error || "Exchange rates unavailable.");
      })
      .catch(() => setFxError("Exchange rates unavailable."));
  }, [step, fx]);

  const packs = useMemo(
    () => (fx && pricingValid ? buildCreditPacks(packNums, creditPriceUsd, fx.rates, ppp) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fx, pricingValid, packUsd.join(), creditPriceUsd, ppp]
  );
  const example = useMemo(
    () =>
      models[0] && creditPriceUsd > 0 && prices[models[0]]
        ? valueTokens({
            modelId: models[0],
            inputTokens: 1000,
            outputTokens: 500,
            targetMarginPercent: margin,
            creditPriceUsd,
            price: prices[models[0]],
          })
        : null,
    [models, margin, creditPriceUsd, prices]
  );
  const setPrice = (id: string, key: keyof ModelPrice, v: string) =>
    setPrices((p) => ({ ...p, [id]: { ...p[id], [key]: v === "" ? NaN : Number(v) } }));

  async function lookUp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/projects/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ websiteUrl: url }),
      });
      const data = (await res.json()) as { site?: SitePreview; error?: string };
      if (!res.ok || !data.site) throw new Error(data.error || "We couldn't read that URL.");
      setSite(data.site);
      setName(data.site.name);
      setDescription(data.site.description);
      setStep(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't read that URL.");
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    if (!site) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/projects/onboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          websiteUrl: site.websiteUrl,
          name,
          description,
          selectedModelIds: models,
          targetMarginPercent: margin,
          geoPppDiscountPercent: ppp,
          creditUnitName: unit,
          creditPriceUsd,
          packPricesUsd: packNums,
          modelPrices: Object.fromEntries(models.map((id) => [id, prices[id]])),
          ...(ownStripe && stripeKey.trim() ? { stripeKey: stripeKey.trim() } : {}),
        }),
      });
      const data = (await res.json()) as { project?: { slug: string }; error?: string };
      if (!res.ok || !data.project) throw new Error(data.error || "Setup failed. Try again.");
      router.push(`/dashboard/sites/${data.project.slug}/install?created=1`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Setup failed. Try again.");
      setBusy(false);
    }
  }

  const toggleModel = (id: string) =>
    setModels((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">Add a website</h1>
      <ol className="mt-5 flex items-center gap-2 text-[13px]" aria-label="Progress">
        {STEPS.map((s, i) => (
          <li key={s} className="flex items-center gap-2">
            <span
              aria-current={i === step ? "step" : undefined}
              className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                i < step ? "bg-indigo-600 text-white" : i === step ? "bg-zinc-900 text-white" : "bg-zinc-200 text-zinc-500"
              }`}
            >
              {i < step ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : i + 1}
            </span>
            <span className={i === step ? "font-medium text-zinc-900" : "text-zinc-500"}>{s}</span>
            {i < STEPS.length - 1 && <span className="mx-1 h-px w-8 bg-zinc-300" aria-hidden="true" />}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <Card className="mt-6 p-6">
          <form onSubmit={lookUp} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="url">Website URL</Label>
              <Input
                id="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://your-app.com"
                inputMode="url"
                autoComplete="url"
                autoFocus
                required
              />
              <p className="text-xs text-zinc-500">The site where your users use AI features. We&apos;ll read its name and icon.</p>
            </div>
            {error && <Alert>{error}</Alert>}
            <div className="flex justify-end">
              <Button type="submit" disabled={busy || !url.trim()}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {busy ? "Looking up…" : "Continue"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {step === 1 && site && (
        <div className="mt-6 space-y-5">
          <Card className="p-6">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={site.faviconUrl} alt="" width={40} height={40} className="h-10 w-10 rounded-lg border border-zinc-100" />
              <div className="min-w-0">
                <div className="text-sm text-zinc-500">{site.domain}</div>
                {!site.scrapedLive && (
                  <div className="text-xs text-amber-700">We couldn&apos;t load the site, so check the details below.</div>
                )}
              </div>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="name">Website name</Label>
                <Input id="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="unit">Credit name</Label>
                <Input id="unit" value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={32} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="desc">Short description</Label>
                <Input id="desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} />
              </div>
            </div>
          </Card>

          <Card className="p-6">
            <fieldset>
              <legend className="text-[15px] font-semibold text-zinc-900">Models you call</legend>
              <p className="mt-0.5 text-[13px] text-zinc-500">Credits are priced from these models&apos; token costs.</p>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {AI_MODELS.map((m) => {
                  const on = models.includes(m.id);
                  return (
                    <label
                      key={m.id}
                      className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${
                        on ? "border-indigo-500 bg-indigo-50/50 ring-1 ring-indigo-500" : "border-zinc-200 hover:border-zinc-300"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => toggleModel(m.id)}
                        className="mt-0.5 h-4 w-4 rounded border-zinc-300 accent-indigo-600"
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-zinc-900">{m.name}</span>
                        <span className="block text-xs text-zinc-500">{m.provider}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </Card>

          {models.length > 0 && (
            <Card className="p-6">
              <h2 className="text-[15px] font-semibold text-zinc-900">What these models cost you</h2>
              <p className="mt-0.5 text-[13px] text-zinc-500">
                USD per 1M tokens. Pre-filled with each provider&apos;s list price — change them if you pay a different rate.
              </p>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[460px] text-left text-[13px]">
                  <thead className="text-zinc-500">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Model</th>
                      <th className="px-3 py-2 font-medium">Input $/1M</th>
                      <th className="px-3 py-2 font-medium">Output $/1M</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {models.map((id) => (
                      <tr key={id}>
                        <td className="py-2 pr-3 font-medium text-zinc-900">{AI_MODELS.find((m) => m.id === id)?.name ?? id}</td>
                        {(["inputPer1MUsd", "outputPer1MUsd"] as const).map((k) => (
                          <td key={k} className="px-3 py-2">
                            <Input
                              type="number"
                              min={0}
                              step="any"
                              aria-label={`${id} ${k === "inputPer1MUsd" ? "input" : "output"} price per 1M tokens`}
                              value={Number.isFinite(prices[id]?.[k]) ? prices[id][k] : ""}
                              onChange={(e) => setPrice(id, k, e.target.value)}
                              className="w-28"
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <AddModel
                existing={models}
                custom={models.filter((m) => !AI_MODELS.some((x) => x.id === m))}
                onAdd={(id, inp, out) => {
                  setPrices((p) => ({ ...p, [id]: { inputPer1MUsd: inp, outputPer1MUsd: out } }));
                  setModels((m) => [...m, id]);
                }}
                onRemove={(id) => setModels((m) => m.filter((x) => x !== id))}
              />
            </Card>
          )}

          <Card className="p-6">
            <h2 className="text-[15px] font-semibold text-zinc-900">What users pay</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor="per1000">Price of 1,000 credits ($)</Label>
                <Input id="per1000" type="number" min={0} step="any" value={per1000} onChange={(e) => setPer1000(e.target.value)} />
              </div>
              {packUsd.map((v, i) => (
                <div key={i} className="space-y-1.5">
                  <Label htmlFor={`pack${i}`}>{["Small", "Medium", "Large"][i]} pack ($)</Label>
                  <Input
                    id={`pack${i}`}
                    type="number"
                    min={1}
                    step="any"
                    value={v}
                    onChange={(e) => setPackUsd((p) => p.map((x, j) => (j === i ? e.target.value : x)))}
                  />
                </div>
              ))}
            </div>
            {!pricingValid && (
              <p className="mt-3 text-xs text-red-600">
                Use a credit price above $0, and three increasing pack prices between $1 and $10,000.
              </p>
            )}
          </Card>

          <Card className="p-6">
            <div className="grid gap-6 sm:grid-cols-2">
              <div>
                <div className="flex items-baseline justify-between">
                  <Label htmlFor="margin">Target gross margin</Label>
                  <span className="text-sm font-semibold tabular-nums text-zinc-900">{margin}%</span>
                </div>
                <input id="margin" type="range" min={30} max={90} value={margin} onChange={(e) => setMargin(Number(e.target.value))} className="mt-3 w-full accent-indigo-600" />
                <p className="mt-1 text-xs text-zinc-500">Share of each credit you keep after model costs.</p>
              </div>
              <div>
                <div className="flex items-baseline justify-between">
                  <Label htmlFor="ppp">India regional discount</Label>
                  <span className="text-sm font-semibold tabular-nums text-zinc-900">{ppp}%</span>
                </div>
                <input id="ppp" type="range" min={0} max={60} step={5} value={ppp} onChange={(e) => setPpp(Number(e.target.value))} className="mt-3 w-full accent-indigo-600" />
                <p className="mt-1 text-xs text-zinc-500">Applied automatically when paying in INR.</p>
              </div>
            </div>
            {example && (
              <div className="mt-6 rounded-lg bg-zinc-50 p-4 text-[13px] text-zinc-600">
                A request to <strong className="text-zinc-900">{example.modelName}</strong> with 1,000 input and 500
                output tokens costs you <strong className="text-zinc-900">${example.providerCostUsd.toFixed(4)}</strong> and
                charges the user <strong className="text-zinc-900">{example.creditsRequired} credits</strong> (
                ${example.billedUsd.toFixed(3)}).
              </div>
            )}
          </Card>

          {error && <Alert>{error}</Alert>}
          <div className="flex items-center justify-between">
            <Button variant="ghost" onClick={() => setStep(0)}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
            </Button>
            <Button onClick={() => setStep(2)} disabled={!models.length || !name.trim() || !pricingValid}>
              Continue
            </Button>
          </div>
        </div>
      )}

      {step === 2 && site && (
        <div className="mt-6 space-y-5">
          <Card className="p-6">
            <h2 className="text-[15px] font-semibold text-zinc-900">What we&apos;ll set up in Stripe</h2>
            <ul className="mt-3 space-y-1.5 text-[13px] text-zinc-600">
              <li>• A Billing Meter and metered price for {name}&apos;s usage</li>
              <li>• A product with three {unit.toLowerCase()} packs in USD, EUR and INR</li>
              <li>• A {ppp}% discount applied automatically to INR payments</li>
            </ul>
            <div className="mt-5 overflow-hidden rounded-lg border border-zinc-200">
              <table className="w-full text-left text-[13px]">
                <thead className="bg-zinc-50 text-zinc-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Pack</th>
                    <th className="px-3 py-2 font-medium">{unit}</th>
                    <th className="px-3 py-2 font-medium">USD</th>
                    <th className="px-3 py-2 font-medium">EUR</th>
                    <th className="px-3 py-2 font-medium">INR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 tabular-nums">
                  {packs.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-3 text-zinc-500">
                      {fxError ?? "Loading today's exchange rates…"}
                    </td>
                  </tr>
                )}
                {packs.map((p) => (
                    <tr key={p.id}>
                      <td className="px-3 py-2 font-medium text-zinc-900">{p.name}</td>
                      <td className="px-3 py-2">{p.credits.toLocaleString()}</td>
                      <td className="px-3 py-2">${p.priceUsd.toLocaleString("en-US")}</td>
                      <td className="px-3 py-2">€{p.priceEur.toFixed(2)}</td>
                      <td className="px-3 py-2">₹{p.priceInrAfterPpp.toLocaleString("en-IN")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {fx && (
              <p className="mt-2 text-xs text-zinc-500">
                Packs are priced in 11 currencies (USD, EUR, GBP, JPY, AUD, CAD, SGD, CHF, BRL, MXN, INR) at {fx.source}{" "}
                from {fx.date} (1 USD = €{fx.rates.EUR.toFixed(4)} = ¥{(fx.rates.JPY ?? 0).toFixed(1)} = ₹{fx.rates.INR.toFixed(2)}).
              </p>
            )}
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              {models.slice(0, 4).map((id) => {
                const r = computeModelRateCard(id, prices[id], margin, creditPriceUsd);
                return (
                  <div key={id} className="rounded-lg border border-zinc-200 px-3 py-2 text-xs">
                    <div className="font-medium text-zinc-900">{r.modelName}</div>
                    <div className="text-zinc-500">
                      Credits per 1K tokens: {r.creditsPer1KInput} input · {r.creditsPer1KOutput} output
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
          <Card className="p-5">
            <div className="text-sm font-semibold text-zinc-900">Stripe account</div>
            <p className="mt-1 text-[13px] text-zinc-500">
              Where this website&apos;s meter, prices and payments live.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-zinc-200 p-3 text-[13px] has-[input:checked]:border-indigo-600 has-[input:checked]:bg-indigo-50/40">
                <input type="radio" name="stripe-acct" checked={!ownStripe} onChange={() => setOwnStripe(false)} className="mt-0.5 accent-indigo-600" />
                <span>
                  <span className="block font-medium text-zinc-900">Tokentill test account</span>
                  <span className="text-zinc-500">Try it with Stripe test cards. Switch to yours later.</span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-zinc-200 p-3 text-[13px] has-[input:checked]:border-indigo-600 has-[input:checked]:bg-indigo-50/40">
                <input type="radio" name="stripe-acct" checked={ownStripe} onChange={() => setOwnStripe(true)} className="mt-0.5 accent-indigo-600" />
                <span>
                  <span className="block font-medium text-zinc-900">My own Stripe account</span>
                  <span className="text-zinc-500">Payments settle to you. Key is stored encrypted.</span>
                </span>
              </label>
            </div>
            {ownStripe && (
              <div className="mt-3">
                <Label htmlFor="stripe-key">Stripe secret or restricted key</Label>
                <Input
                  id="stripe-key"
                  type="password"
                  autoComplete="off"
                  placeholder="sk_test_… or rk_test_…"
                  value={stripeKey}
                  onChange={(e) => setStripeKey(e.target.value)}
                />
                <p className="mt-1.5 text-xs text-zinc-500">
                  A restricted key needs write access to Billing, Checkout Sessions, Customers, Products, Prices, Coupons,
                  Promotion codes, PaymentIntents and Webhook endpoints.{" "}
                  <a href="/docs/connect-stripe" target="_blank" className="font-medium text-indigo-600 hover:text-indigo-500">
                    Step-by-step guide
                  </a>
                </p>
              </div>
            )}
          </Card>
          {error && <Alert>{error}</Alert>}
          <div className="flex items-center justify-between">
            <Button variant="ghost" onClick={() => setStep(1)} disabled={busy}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
            </Button>
            <Button onClick={create} disabled={busy || !fx || (ownStripe && !stripeKey.trim())} size="lg">
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {busy ? "Setting up Stripe…" : "Create website"}
            </Button>
          </div>
          {busy && <p className="text-right text-xs text-zinc-500" aria-live="polite">This usually takes 10–20 seconds.</p>}
        </div>
      )}
    </div>
  );
}
