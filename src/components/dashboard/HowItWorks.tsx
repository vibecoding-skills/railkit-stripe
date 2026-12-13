import Link from "next/link";
import {
  ArrowRight,
  BadgePercent,
  Banknote,
  BookOpen,
  Clock,
  CreditCard,
  Gauge,
  Layers,
  Receipt,
  RefreshCw,
  ShieldCheck,
  ShoppingCart,
  Tag,
  Ticket,
  UserCog,
  Webhook,
  type LucideIcon,
} from "lucide-react";
import { Card, CardHeader } from "@/components/ui/primitives";

const STEPS: Array<{ title: string; icon: LucideIcon; body: string }> = [
  {
    title: "Price",
    icon: Tag,
    body: "Your model costs (synced to list prices) plus a target margin become a credit price, with packs and plans in 11 currencies.",
  },
  {
    title: "Sell",
    icon: ShoppingCart,
    body: "Buyers pay through Stripe Checkout in their own currency, with regional discounts, free trials, monthly plans and auto top-up.",
  },
  {
    title: "Meter",
    icon: Gauge,
    body: "Each AI request is priced from its real tokens and checked against the balance first (HTTP 402 when empty). Usage goes to a Stripe Billing Meter.",
  },
  {
    title: "Get paid",
    icon: Banknote,
    body: "Payments settle to your Stripe account, usage beyond credits lands on monthly invoices, and you get webhooks and revenue by country.",
  },
];

const STRIPE_FEATURES: Array<{ name: string; icon: LucideIcon; body: string }> = [
  { name: "Billing Meters", icon: Gauge, body: "Meter events record every priced request." },
  { name: "Products & prices", icon: Layers, body: "One price per pack or plan, with currency_options." },
  { name: "Checkout", icon: CreditCard, body: "Hosted payment for credit packs and subscriptions." },
  { name: "Credit grants", icon: Ticket, body: "Paid, plan, trial and bonus credits, with expiry." },
  { name: "Subscriptions & invoices", icon: Receipt, body: "Monthly plans, with overage billed on the invoice." },
  { name: "Promotion codes", icon: BadgePercent, body: "Regional pricing applied at checkout." },
  { name: "PaymentIntents (off-session)", icon: RefreshCw, body: "Auto top-up charges the saved card." },
  { name: "Radar metadata", icon: ShieldCheck, body: "Feeds a rule that flags regional-discount abuse." },
  { name: "Webhooks", icon: Webhook, body: "Signed endpoint per connected account." },
  { name: "Test clocks", icon: Clock, body: "Simulate renewals and expiry in test mode." },
  { name: "Customer Portal", icon: UserCog, body: "Buyers manage plans, cards and invoices." },
];

/** Static explainer for the dashboard home: the four-step flow and the Stripe features it uses. */
export function HowItWorks() {
  return (
    <section aria-labelledby="how-it-works" className="mt-10 space-y-6">
      <Card>
        <CardHeader
          title={<span id="how-it-works">How Tokentill works</span>}
          description="From your model costs to money in your Stripe account."
        />
        <ol className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative rounded-lg border border-zinc-200 p-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 flex-none items-center justify-center rounded-lg bg-indigo-50">
                  <s.icon className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                </span>
                <div>
                  <div className="text-xs font-semibold text-zinc-400">Step {i + 1}</div>
                  <div className="text-sm font-semibold text-zinc-900">{s.title}</div>
                </div>
              </div>
              <p className="mt-3 text-[13px] leading-relaxed text-zinc-500">{s.body}</p>
              {i < STEPS.length - 1 && (
                <ArrowRight
                  className="absolute top-1/2 -right-3 z-10 hidden h-4 w-4 -translate-y-1/2 rounded-full bg-white text-zinc-300 lg:block"
                  aria-hidden="true"
                />
              )}
            </li>
          ))}
        </ol>
      </Card>

      <Card>
        <CardHeader
          title="What runs in your Stripe account"
          description="Tokentill sets these up in the connected account; you can see each one in the Stripe Dashboard."
        />
        <ul className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3">
          {STRIPE_FEATURES.map((f) => (
            <li key={f.name} className="flex gap-3 rounded-lg border border-zinc-200 p-3">
              <f.icon className="mt-0.5 h-4 w-4 flex-none text-indigo-600" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-zinc-900">{f.name}</div>
                <div className="mt-0.5 text-xs text-zinc-500">{f.body}</div>
              </div>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-zinc-100 px-5 py-3 text-[13px]">
          <Link
            href="/docs/connect-stripe"
            className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-indigo-500"
          >
            Connect your existing Stripe account <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <Link href="/docs" className="inline-flex items-center gap-1 text-zinc-500 hover:text-zinc-900">
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" /> Read the docs
          </Link>
        </div>
      </Card>
    </section>
  );
}
