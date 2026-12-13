import Link from "next/link";
import { Logo } from "@/components/ui/Logo";

export function SiteFooter() {
  return (
    <footer className="border-t border-zinc-200 bg-zinc-50">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 sm:grid-cols-[1.5fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-3 max-w-xs text-sm text-zinc-500">
            Usage-based billing for AI products, built on Stripe.
          </p>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-zinc-900">Product</h3>
          <ul className="mt-3 space-y-2 text-sm text-zinc-600">
            <li><Link href="/#how-it-works" className="hover:text-zinc-900">How it works</Link></li>
            <li><Link href="/#features" className="hover:text-zinc-900">Features</Link></li>
            <li><Link href="/#pricing" className="hover:text-zinc-900">Pricing</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-zinc-900">Developers</h3>
          <ul className="mt-3 space-y-2 text-sm text-zinc-600">
            <li><Link href="/docs" className="hover:text-zinc-900">Documentation</Link></li>
            <li><Link href="/docs#metering-api" className="hover:text-zinc-900">Metering API</Link></li>
            <li><Link href="/signup" className="hover:text-zinc-900">Create an account</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-zinc-200">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-5 py-5 text-xs text-zinc-500">
          <span>© {new Date().getFullYear()} Tokentill</span>
          <span>Payments processed by Stripe</span>
        </div>
      </div>
    </footer>
  );
}
