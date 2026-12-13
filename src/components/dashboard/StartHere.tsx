import Link from "next/link";
import { ArrowRight } from "lucide-react";

/** Guided path through the product: connect Stripe, price usage, sell abroad, see revenue. */
export function StartHere({ demoSlug }: { demoSlug: string | null }) {
  const site = demoSlug ? `/dashboard/sites/${demoSlug}` : null;
  const steps: Array<{ title: string; body: string; href: string; cta: string; external?: boolean }> = [
    {
      title: "Add your website and connect Stripe",
      body: "Enter any URL, pick models and margin, then paste a Stripe restricted key (or use the test account). Tokentill creates the meter, prices in 11 currencies and webhook in that Stripe account.",
      href: "/dashboard/new",
      cta: "Add website",
    },
    {
      title: "How an existing Stripe account is linked",
      body: "Create a restricted key with the listed permissions, paste it, and it's stored encrypted. Everything runs in your own account.",
      href: "/docs/connect-stripe",
      cta: "Read the guide",
    },
    ...(site
      ? [
          {
            title: "The credit economy, set up",
            body: "Model costs synced to list prices, margin, packs and a monthly plan in 11 currencies, free trial credits, regional discounts, per-buyer limits.",
            href: `${site}/pricing`,
            cta: "Open Pricing",
          },
          {
            title: "Everything it created in Stripe",
            body: "Meter, product, prices, promotion codes, webhook, plus a Radar rule that catches regional discounts paid with foreign cards.",
            href: `${site}/stripe`,
            cta: "Open Stripe tab",
          },
          {
            title: "Buy as a customer abroad",
            body: "Pick a country (Japan, Brazil, India…), see local prices and the regional discount, and pay with test card 4242 4242 4242 4242.",
            href: `/p/${demoSlug}`,
            cta: "Open checkout",
            external: true,
          },
          {
            title: "Revenue, buyers and abuse checks",
            body: "Sales by country and currency, each buyer's plan credits, invoice preview and test clock, and any flagged purchases.",
            href: site,
            cta: "Open Overview",
          },
        ]
      : []),
  ];
  return (
    <section className="mt-8 rounded-xl border border-indigo-200 bg-indigo-50/40 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold text-zinc-900">Start here</h2>
        <p className="text-xs text-zinc-500">About 5 minutes. Everything runs in Stripe test mode.</p>
      </div>
      <ol className="mt-4 grid gap-3 md:grid-cols-2">
        {steps.map((s, i) => (
          <li key={s.title} className="flex gap-3 rounded-lg border border-zinc-200 bg-white p-4">
            <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-indigo-600 text-xs font-semibold text-white">
              {i + 1}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-zinc-900">{s.title}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-zinc-500">{s.body}</span>
              <Link
                href={s.href}
                target={s.external ? "_blank" : undefined}
                className="mt-2 inline-flex items-center gap-1 text-[13px] font-medium text-indigo-600 hover:text-indigo-500"
              >
                {s.cta} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
