import {
  ArrowRight,
  BadgeDollarSign,
  Check,
  Code2,
  Gauge,
  Globe2,
  Plug,
  ReceiptText,
  ShieldCheck,
} from "lucide-react";
import { ButtonLink } from "@/components/ui/primitives";
import { getRequestOrigin } from "@/lib/origin";

export const metadata = {
  title: { absolute: "RailKit — Usage billing for AI products" },
};

const STEPS = [
  {
    icon: Globe2,
    title: "Add your website",
    body: "Enter your URL and the AI models you use. RailKit prices a credit from real model costs and your target margin, then sets up the meter, product, prices and regional discounts in Stripe.",
  },
  {
    icon: Plug,
    title: "Install one snippet",
    body: "Paste the script tag into your site to give users a balance and a checkout. Meter usage from your server with one API call. Your dashboard shows the site as connected as soon as it calls RailKit.",
  },
  {
    icon: BadgeDollarSign,
    title: "Get paid for usage",
    body: "Users buy credit packs through Stripe Checkout. Each AI request deducts credits and is reported to Stripe Billing, and requests are refused with HTTP 402 once a balance runs out.",
  },
];

const FEATURES = [
  {
    icon: Gauge,
    title: "Prices from your real costs",
    body: "Per-model token rates for Gemini, OpenAI and Anthropic, combined with your margin target, become a single credit price and three packs.",
  },
  {
    icon: ReceiptText,
    title: "Stripe-native billing",
    body: "Billing Meters, Checkout, credit grants, invoices and the Customer Portal — all created in your Stripe account, so the money and data stay yours.",
  },
  {
    icon: ShieldCheck,
    title: "Hard usage limits",
    body: "A balance check runs before every model call. Users without credits get HTTP 402 and a top-up link instead of an unpaid request.",
  },
  {
    icon: Globe2,
    title: "Local currencies",
    body: "Sell in USD, EUR and INR, with an automatic regional discount for India so pricing works for every market you sell into.",
  },
  {
    icon: Plug,
    title: "Drop-in widget",
    body: "A balance pill and purchase sheet that works on any site. Hide the pill and call window.RailKit.open() from your own buttons.",
  },
  {
    icon: Code2,
    title: "OpenAI & Gemini compatible",
    body: "Point your existing SDK at RailKit's proxy and every request is metered automatically, with no other code changes.",
  },
];

const COMPARISON: string[][] = [
  ["Who pays you", "Your end users", "Your customers", "Your end users", "Nobody — they bill you"],
  ["Credit price from model cost + margin", "Yes, in the setup wizard", "Some, with configuration", "Partly", "No"],
  ["Drop-in widget for end users", "Yes", "Build your own", "Some", "No"],
  ["Meters with your own model keys", "Yes (proxy or API)", "API only", "API only", "Yes, but no end-user billing"],
  ["Regional pricing (India PPP)", "Built in", "Manual", "Manual", "No"],
  ["Entitlements, plans & feature flags", "Not yet", "Yes", "Yes", "No"],
  ["Sales tax / VAT", "Use Stripe Tax", "Varies", "Varies", "n/a"],
];

const FAQ = [
  {
    q: "Do I need my own Stripe account?",
    a: "RailKit creates every billing object — meter, product, prices, coupons — in the connected Stripe account, and payments settle there. Nothing is pooled.",
  },
  {
    q: "Why not just use Stripe Billing directly?",
    a: "You can — RailKit is built on it. RailKit adds the parts you'd otherwise build: turning per-model token costs into a credit price, a widget and receipt page for your users, balance checks before each model call, and a dashboard for usage and margin.",
  },
  {
    q: "How do my users pay?",
    a: "Through Stripe Checkout, in USD, EUR or INR. After paying they land on a receipt page with their new balance and a link back to your site.",
  },
  {
    q: "What happens when a user runs out of credits?",
    a: "The metering API and the proxy return HTTP 402 with a top-up URL before any model call is made, so you never pay for usage you can't bill.",
  },
  {
    q: "How do I know my site is connected?",
    a: "Your dashboard marks a website as connected the first time its widget or server calls RailKit. You can also run an installation check that looks for the snippet on your homepage.",
  },
];

export default async function HomePage() {
  const origin = await getRequestOrigin();
  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="rk-grid-fade pointer-events-none absolute inset-0" aria-hidden="true" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-5 pb-20 pt-16 md:pt-24 lg:grid-cols-[1.05fr_1fr]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-medium text-zinc-600">
              <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" aria-hidden="true" />
              Built on Stripe Billing
            </p>
            <h1 className="mt-5 text-4xl font-semibold tracking-tight text-zinc-900 sm:text-5xl sm:leading-[1.08]">
              Charge your users for AI, at the margin you choose.
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-zinc-600">
              RailKit turns what each model costs you into credit packs your users buy, sets up
              Stripe for you, and gives you a drop-in checkout and a metering API. Payments land in
              your own Stripe account, and your model API keys stay yours.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <ButtonLink href="/signup" size="lg">
                Get started <ArrowRight className="h-4 w-4" />
              </ButtonLink>
              <ButtonLink href="/docs" variant="secondary" size="lg">
                Read the docs
              </ButtonLink>
            </div>
          </div>

          {/* How a request becomes revenue (illustration, no sample data) */}
          <div className="relative" aria-hidden="true">
            <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-[0_30px_80px_-30px_rgba(24,24,27,0.35)]">
              <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Every request</div>
              <ol className="mt-4 space-y-3">
                {[
                  ["Your user makes an AI request", "Balance checked first — no credits, no model call", "bg-zinc-900"],
                  ["Tokens are counted", "From the provider's own usage data", "bg-indigo-600"],
                  ["Credits are deducted", "Your model cost + your margin", "bg-indigo-500"],
                  ["Usage reported to Stripe", "Billing Meter event on your account", "bg-violet-500"],
                ].map(([t, d, c], i) => (
                  <li key={t} className="flex items-start gap-3 rounded-xl border border-zinc-200 bg-zinc-50/60 p-3">
                    <span className={`flex h-6 w-6 flex-none items-center justify-center rounded-full text-[11px] font-semibold text-white ${c}`}>
                      {i + 1}
                    </span>
                    <span>
                      <span className="block text-sm font-medium text-zinc-900">{t}</span>
                      <span className="block text-xs text-zinc-500">{d}</span>
                    </span>
                  </li>
                ))}
              </ol>
              <div className="mt-4 flex items-center justify-between rounded-xl bg-zinc-900 px-4 py-3 text-sm text-white">
                <span>Out of credits?</span>
                <span className="rounded-md bg-white/10 px-2 py-0.5 font-mono text-xs">HTTP 402 → Buy credits</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="scroll-mt-20 border-t border-zinc-200 bg-zinc-50/60">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <h2 className="text-3xl font-semibold tracking-tight text-zinc-900">How it works</h2>
          <p className="mt-3 max-w-2xl text-zinc-600">
            Three steps from a free AI feature to a paid one.
          </p>
          <ol className="mt-10 grid gap-5 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="rounded-xl border border-zinc-200 bg-white p-6">
                <div className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-zinc-900 text-xs font-semibold text-white">
                    {i + 1}
                  </span>
                  <s.icon className="h-5 w-5 text-indigo-600" aria-hidden="true" />
                </div>
                <h3 className="mt-4 font-semibold text-zinc-900">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Integration */}
      <section className="border-t border-zinc-200">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-20 lg:grid-cols-2">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight text-zinc-900">
              Two pieces of code. That&apos;s the integration.
            </h2>
            <p className="mt-3 text-zinc-600">
              The widget handles balances and checkout in the browser. Your server reports usage
              with your secret key, and RailKit takes care of pricing, credits and Stripe.
            </p>
            <ul className="mt-6 space-y-2.5 text-sm text-zinc-700">
              {[
                "Works with any stack — it's a script tag and a REST call",
                "Your secret key never touches the browser",
                "Balance checks happen before the model call, not after",
              ].map((t) => (
                <li key={t} className="flex gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 flex-none text-emerald-600" aria-hidden="true" />
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-3">
            <pre className="overflow-x-auto rounded-xl bg-zinc-950 p-4 text-[12.5px] leading-relaxed text-zinc-100">
              <code className="font-mono">
                <span className="text-zinc-500">{"<!-- 1. In your site's HTML -->\n"}</span>
                {`<script src="${origin}/api/embed.js"\n        data-project="your-site"\n        data-user="{{ user.id }}" async></script>`}
              </code>
            </pre>
            <pre className="overflow-x-auto rounded-xl bg-zinc-950 p-4 text-[12.5px] leading-relaxed text-zinc-100">
              <code className="font-mono">
                <span className="text-zinc-500">{"// 2. On your server, after each AI call\n"}</span>
                {`await fetch("${origin}/api/v1/meter", {\n  method: "POST",\n  headers: { "x-api-key": process.env.RAILKIT_SECRET_KEY },\n  body: JSON.stringify({ userId, modelId, inputTokens, outputTokens }),\n});`}
              </code>
            </pre>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="scroll-mt-20 border-t border-zinc-200 bg-zinc-50/60">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <h2 className="text-3xl font-semibold tracking-tight text-zinc-900">
            Everything between your model bill and your revenue
          </h2>
          <div className="mt-10 grid gap-px overflow-hidden rounded-xl border border-zinc-200 bg-zinc-200 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="bg-white p-6">
                <f.icon className="h-5 w-5 text-indigo-600" aria-hidden="true" />
                <h3 className="mt-4 font-semibold text-zinc-900">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600">{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Ownership */}
      <section className="border-t border-zinc-200">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <h2 className="text-3xl font-semibold tracking-tight text-zinc-900">Your money, your keys, your Stripe</h2>
          <p className="mt-3 max-w-2xl text-zinc-600">
            RailKit is billing software, not a middleman. It never holds your revenue or resells model access.
          </p>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {[
              ["Payments settle in your Stripe account", "Checkout, credit grants, invoices and the Customer Portal all run on your Stripe account. Payouts follow your normal Stripe schedule."],
              ["Bring your own model keys", "Your OpenAI, Gemini or Anthropic keys and contracts stay yours. RailKit only reads token counts to charge credits."],
              ["Nothing is locked in", "Meters, products and prices are created in your Stripe account, so they stay there and keep working with Stripe if you stop using RailKit."],
            ].map(([t, d]) => (
              <div key={t} className="rounded-xl border border-zinc-200 p-6">
                <ShieldCheck className="h-5 w-5 text-emerald-600" aria-hidden="true" />
                <h3 className="mt-4 font-semibold text-zinc-900">{t}</h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Comparison */}
      <section className="border-t border-zinc-200 bg-zinc-50/60">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <h2 className="text-3xl font-semibold tracking-tight text-zinc-900">Where RailKit fits</h2>
          <p className="mt-3 max-w-2xl text-zinc-600">
            An honest look at the usual alternatives. Pick the tool that matches the job.
          </p>
          <div className="mt-10 overflow-x-auto rounded-xl border border-zinc-200 bg-white">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-zinc-200 text-zinc-500">
                <tr>
                  <th className="px-5 py-3 font-medium"> </th>
                  <th className="px-4 py-3 font-semibold text-zinc-900">RailKit</th>
                  <th className="px-4 py-3 font-medium">Usage-billing platforms</th>
                  <th className="px-4 py-3 font-medium">AI billing layers</th>
                  <th className="px-4 py-3 font-medium">Model gateways</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-zinc-700">
                {COMPARISON.map(([row, ...cells]) => (
                  <tr key={row}>
                    <td className="px-5 py-3 font-medium text-zinc-900">{row}</td>
                    {cells.map((c, i) => (
                      <td key={i} className={`px-4 py-3 ${i === 0 ? "bg-indigo-50/40 font-medium text-zinc-900" : ""}`}>
                        {c}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-zinc-500">
            Usage-billing platforms: e.g. Stripe Billing, Orb, Lago. AI billing layers: e.g. Autumn, Schematic. Model
            gateways: e.g. OpenRouter, Helicone, LiteLLM. Capabilities vary by product and plan.
          </p>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="scroll-mt-20 border-t border-zinc-200">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <div className="mx-auto max-w-xl text-center">
            <h2 className="text-3xl font-semibold tracking-tight text-zinc-900">Simple pricing</h2>
            <p className="mt-3 text-zinc-600">Free while RailKit is in beta.</p>
          </div>
          <div className="mx-auto mt-10 max-w-md rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm">
            <div className="flex items-baseline gap-2">
              <span className="text-4xl font-semibold tracking-tight text-zinc-900">$0</span>
              <span className="text-zinc-500">during beta</span>
            </div>
            <p className="mt-2 text-sm text-zinc-600">
              Standard Stripe processing fees apply to your users&apos; payments.
            </p>
            <ul className="mt-6 space-y-2.5 text-sm text-zinc-700">
              {[
                "Up to 20 websites per account",
                "Unlimited customers and metered requests",
                "Checkout in USD, EUR and INR",
                "Widget, metering API and model proxy",
              ].map((t) => (
                <li key={t} className="flex gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 flex-none text-emerald-600" aria-hidden="true" />
                  {t}
                </li>
              ))}
            </ul>
            <ButtonLink href="/signup" size="lg" className="mt-8 w-full">
              Create your account
            </ButtonLink>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="border-t border-zinc-200 bg-zinc-50/60">
        <div className="mx-auto max-w-3xl px-5 py-20">
          <h2 className="text-3xl font-semibold tracking-tight text-zinc-900">Questions</h2>
          <dl className="mt-8 divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white">
            {FAQ.map((f) => (
              <div key={f.q} className="p-6">
                <dt className="font-medium text-zinc-900">{f.q}</dt>
                <dd className="mt-2 text-sm leading-relaxed text-zinc-600">{f.a}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t border-zinc-200">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-5 py-16 md:flex-row md:items-center">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-zinc-900">
              Start charging for your AI features today.
            </h2>
            <p className="mt-2 text-zinc-600">Connect a website in a few minutes. No credit card needed.</p>
          </div>
          <ButtonLink href="/signup" size="lg">
            Get started <ArrowRight className="h-4 w-4" />
          </ButtonLink>
        </div>
      </section>
    </>
  );
}
