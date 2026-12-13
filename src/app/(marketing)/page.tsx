import { ArrowRight, Bot, Check, ExternalLink } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { HeroAnimation } from "@/components/marketing/HeroAnimation";
import { CodeBlock } from "@/components/ui/CodeBlock";
import { ButtonLink } from "@/components/ui/primitives";
import { getRequestOrigin } from "@/lib/origin";

export const metadata = {
  title: { absolute: "Tokentill — Usage billing for AI products" },
};

const HERO_FACTS = [
  { value: "11 currencies", label: "Live ECB rates" },
  { value: "6 regional discounts", label: "Checked against card country" },
  { value: "Before every call", label: "Balance checked" },
  { value: "15+ Stripe APIs", label: "In your own account" },
  { value: "Trials · packs · plans · auto top-up", label: "Ways to sell credits" },
];

const STRIPE_PIECES = [
  "Billing Meters",
  "Checkout",
  "Credit grants",
  "Subscriptions",
  "Invoices",
  "Promotion codes",
  "Radar",
  "Webhooks",
];

const HIGHLIGHTS = [
  "Payments go straight to your own Stripe account. Nothing is pooled.",
  "Your model API keys stay yours. Tokentill only counts tokens.",
  "A request is blocked before the model call when credits run out.",
];

const FAQ = [
  {
    q: "Do I need my own Stripe account?",
    a: "To take real payments, yes. Create a free account at stripe.com, then paste a secret or restricted key when you add your website (or later on its Stripe tab). Tokentill checks the key, stores it encrypted, and creates the meter, prices, coupons and webhook in your account, so payments settle to you and nothing is pooled. To try Tokentill first, skip the key and your site runs on Tokentill's Stripe test account with test cards. Your users never need a Stripe account; they just pay at checkout. The Connect your Stripe account guide in the docs walks through every step.",
  },
  {
    q: "What happens when a user runs out of credits?",
    a: "The API returns HTTP 402 with a top-up link before any model call is made, so you never pay for usage you can't bill.",
  },
  {
    q: "Can I sell to customers outside India from an Indian Stripe account?",
    a: "Yes. Tokentill collects the buyer's name and billing address that export payments need, charges buyers in India in INR as RBI requires, and doesn't offer saved-card charges on Indian cards, which need an e-mandate. Stripe Tax isn't available to India-based accounts, so tax abroad isn't calculated for you.",
  },
  {
    q: "What does Tokentill cost?",
    a: "Free until you bill $1,000 a month. After that, 1% of the AI revenue Tokentill bills (or 0.5% + $299/month at scale). Stripe's own processing fees are separate and go straight to Stripe.",
  },
];

function StepCard({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: ReactNode;
}) {
  return (
    <li className="flex flex-col rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-indigo-600 text-lg font-semibold text-white">
          {n}
        </span>
        <h3 className="text-lg font-semibold text-zinc-900">{title}</h3>
      </div>
      <div className="mt-4 flex flex-1 flex-col gap-3 text-sm leading-relaxed text-zinc-600">{children}</div>
    </li>
  );
}

const PLANS = [
  {
    name: "Starter",
    price: "Free",
    sub: "up to $1,000 billed a month",
    featured: false,
    features: ["All billing features", "11 currencies, regional pricing", "Tokentill badge on the widget"],
  },
  {
    name: "Growth",
    price: "1%",
    sub: "of billed revenue, no monthly fee",
    featured: true,
    features: ["No badge", "Auto top-up and abuse flags", "Owner webhooks", "Email support"],
  },
  {
    name: "Scale",
    price: "0.5% + $299",
    sub: "per month, for $50k+ billed a month",
    featured: false,
    features: ["Everything in Growth", "Custom regions and limits", "Priority support and SLA"],
  },
  {
    name: "Platforms",
    price: "Custom",
    sub: "marketplaces and Stripe Connect",
    featured: false,
    features: ["Many sellers, one integration", "Volume pricing", "Dedicated onboarding"],
  },
];

export default async function HomePage() {
  const origin = await getRequestOrigin();

  const snippet = `<script
  src="${origin}/api/embed.js"
  data-project="your-site"
  data-user="USER_ID"
  async></script>`;
  const meter = `await fetch("${origin}/api/v1/meter", {
  method: "POST",
  headers: { "x-api-key": process.env.TOKENTILL_SECRET_KEY },
  body: JSON.stringify({
    userId, modelId, inputTokens, outputTokens,
  }),
});`;
  const mcpCli = `claude mcp add --transport http tokentill \\
  ${origin}/api/mcp \\
  --header "Authorization: Bearer rk_proj_YOUR_SECRET_KEY"`;
  const mcpJson = JSON.stringify(
    {
      mcpServers: {
        tokentill: {
          type: "http",
          url: `${origin}/api/mcp`,
          headers: { Authorization: "Bearer rk_proj_YOUR_SECRET_KEY" },
        },
      },
    },
    null,
    2,
  );

  const agentLinks = [
    { href: "/docs/mcp", label: "MCP guide", external: false },
    {
      href: "https://github.com/vibecoding-skills/railkit-stripe/blob/main/AGENTS.md",
      label: "AGENTS.md (paste into your coding agent)",
      external: true,
    },
    { href: "/llms.txt", label: "llms.txt", external: false },
    {
      href: "https://github.com/vibecoding-skills/railkit-stripe/tree/main/sdk",
      label: "TypeScript SDK",
      external: true,
    },
  ];

  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="rk-grid-fade pointer-events-none absolute inset-0" aria-hidden="true" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-5 pb-20 pt-16 md:pt-24 lg:grid-cols-[1.05fr_1fr]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-white px-3 py-1 text-sm font-medium text-zinc-700 shadow-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-gradient-to-r from-indigo-600 to-violet-500" aria-hidden="true" />
              When{" "}
              <span className="bg-gradient-to-r from-indigo-600 to-violet-600 bg-clip-text font-semibold text-transparent">
                tokenomics
              </span>{" "}
              meet Stripe
            </p>
            <h1 className="mt-5 text-4xl font-semibold tracking-tight text-zinc-900 sm:text-5xl sm:leading-[1.08]">
              Sell AI to the world, at the margin you choose.
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-zinc-600">
              Your users buy credits, every AI request spends them, and the money lands in your own Stripe
              account.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <ButtonLink href="/login" size="lg">
                Log in <ArrowRight className="h-4 w-4" />
              </ButtonLink>
              <ButtonLink href="/docs" variant="secondary" size="lg">
                Read the docs
              </ButtonLink>
            </div>
          </div>

          <HeroAnimation />

          <div className="lg:col-span-2">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {HERO_FACTS.map((f) => (
                <div
                  key={f.label}
                  className="flex flex-col-reverse justify-end rounded-2xl border border-zinc-200 bg-white px-4 py-3 shadow-sm last:col-span-2 sm:last:col-span-1"
                >
                  <dt className="text-xs text-zinc-500">{f.label}</dt>
                  <dd className="mt-0.5 text-base font-semibold tracking-tight text-zinc-900">{f.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      {/* How it works: 3 steps */}
      <section id="how-it-works" className="scroll-mt-20 border-t border-zinc-200 bg-zinc-50/60">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <h2 className="text-3xl font-semibold tracking-tight text-zinc-900">How it works — 3 steps</h2>
          <ol className="mt-10 grid gap-5 lg:grid-cols-3">
            <StepCard n={1} title="Add your website">
              <p>Enter your URL and pick the AI models you use, or add any model with its cost.</p>
              <p>Set your margin and credit packs.</p>
              <p>Paste a restricted Stripe key so payments go to your own Stripe.</p>
            </StepCard>
            <StepCard n={2} title="Add one snippet">
              <p>Paste one script tag so users see their balance and can buy credits.</p>
              <p>Report each AI call from your server with one API call.</p>
              <p>Both snippets are below, ready to copy.</p>
            </StepCard>
            <StepCard n={3} title="Get paid worldwide">
              <p>Users pay in their own currency: 11 currencies, with regional discounts.</p>
              <p>Requests stop at zero balance (HTTP 402), so you never pay for unbilled usage.</p>
              <p>Usage and revenue show up in your dashboard.</p>
            </StepCard>
          </ol>
          <div className="mt-8 grid gap-5 lg:grid-cols-2">
            <div className="min-w-0">
              <p className="mb-2 text-sm font-medium text-zinc-900">
                <span className="mr-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-semibold text-white">2</span>
                In your site&apos;s HTML
              </p>
              <CodeBlock code={snippet} title="index.html" />
            </div>
            <div className="min-w-0">
              <p className="mb-2 text-sm font-medium text-zinc-900">
                <span className="mr-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-semibold text-white">2</span>
                On your server, after each AI call
              </p>
              <CodeBlock code={meter} title="server.ts" />
            </div>
          </div>
        </div>
      </section>

      {/* AI agent / MCP */}
      <section id="agents" className="scroll-mt-20 border-t border-zinc-200">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Bot className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="text-3xl font-semibold tracking-tight text-zinc-900">Use it from your AI agent</h2>
          </div>
          <p className="mt-3 max-w-2xl text-zinc-600">
            Claude, Cursor or any MCP client can manage billing for your site: prices, packs, customers and usage.
            Paste one of these, using your project&apos;s secret key.
          </p>
          <div className="mt-8 grid gap-5 lg:grid-cols-2">
            <div>
              <p className="mb-2 text-sm font-medium text-zinc-900">Claude Code</p>
              <CodeBlock code={mcpCli} title="terminal" />
            </div>
            <div>
              <p className="mb-2 text-sm font-medium text-zinc-900">Cursor, Claude Desktop or any MCP client</p>
              <CodeBlock code={mcpJson} title="mcp.json" />
            </div>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            {agentLinks.map((l) =>
              l.external ? (
                <a
                  key={l.href}
                  href={l.href}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-sm font-medium text-indigo-700 hover:border-indigo-300 hover:bg-indigo-50"
                >
                  {l.label} <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              ) : (
                <Link
                  key={l.href}
                  href={l.href}
                  className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-sm font-medium text-indigo-700 hover:border-indigo-300 hover:bg-indigo-50"
                >
                  {l.label} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              ),
            )}
          </div>
        </div>
      </section>

      {/* Built on Stripe */}
      <section id="features" className="scroll-mt-20 border-t border-zinc-200 bg-zinc-50/60">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <h2 className="text-2xl font-semibold tracking-tight text-zinc-900">Built on Stripe</h2>
          <div className="mt-5 flex flex-wrap gap-2">
            {STRIPE_PIECES.map((s) => (
              <span
                key={s}
                className="rounded-full border border-zinc-200 bg-white px-3 py-1 text-sm font-medium text-zinc-700"
              >
                {s}
              </span>
            ))}
          </div>
          <ul className="mt-6 grid gap-3 text-sm text-zinc-700 md:grid-cols-3">
            {HIGHLIGHTS.map((t) => (
              <li key={t} className="flex gap-2.5">
                <Check className="mt-0.5 h-4 w-4 flex-none text-emerald-600" aria-hidden="true" />
                {t}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* FAQ */}
      <section className="border-t border-zinc-200">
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

      {/* Pricing */}
      <section id="pricing" className="scroll-mt-20 border-t border-zinc-200 bg-zinc-50/60">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <h2 className="text-3xl font-semibold tracking-tight text-zinc-900">Pricing</h2>
          <p className="mt-3 max-w-2xl text-zinc-600">
            Free until you earn. Then a small share of the AI revenue we bill, so we only grow when you do. Payments run
            on your own Stripe account; Stripe&apos;s processing fees are separate.
          </p>
          <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {PLANS.map((p) => (
              <div
                key={p.name}
                className={`flex flex-col rounded-2xl border bg-white p-6 ${
                  p.featured ? "border-indigo-500 ring-1 ring-indigo-500" : "border-zinc-200"
                }`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-semibold text-zinc-900">{p.name}</h3>
                  {p.featured && (
                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">Most popular</span>
                  )}
                </div>
                <p className="mt-4 text-3xl font-semibold tracking-tight text-zinc-900">{p.price}</p>
                <p className="mt-1 text-sm text-zinc-500">{p.sub}</p>
                <ul className="mt-6 space-y-2 text-sm text-zinc-700">
                  {p.features.map((f) => (
                    <li key={f} className="flex gap-2">
                      <Check className="mt-0.5 h-4 w-4 flex-none text-indigo-600" aria-hidden="true" />
                      {f}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="mt-6 text-sm text-zinc-500">
            Example: an AI app billing $20,000 a month on Growth pays Tokentill $200 a month. No setup fee, no merchant-of-record
            markup, and we never hold your money.
          </p>
          <div className="mt-8">
            <ButtonLink href="/login" size="lg">
              Log in <ArrowRight className="h-4 w-4" />
            </ButtonLink>
          </div>
        </div>
      </section>
    </>
  );
}
