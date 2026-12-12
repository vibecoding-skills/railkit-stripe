"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { seg: "", label: "Overview" },
  { seg: "install", label: "Install" },
  { seg: "customers", label: "Customers" },
  { seg: "usage", label: "Usage" },
  { seg: "pricing", label: "Pricing" },
  { seg: "stripe", label: "Stripe" },
  { seg: "settings", label: "Settings" },
];

export function SiteTabs({ slug }: { slug: string }) {
  const path = usePathname();
  const base = `/dashboard/sites/${slug}`;
  return (
    <nav aria-label="Website sections" className="-mb-px flex gap-1 overflow-x-auto">
      {TABS.map((t) => {
        const href = t.seg ? `${base}/${t.seg}` : base;
        const active = t.seg ? path.startsWith(href) : path === base;
        return (
          <Link
            key={t.label}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-[13px] font-medium ${
              active ? "border-zinc-900 text-zinc-900" : "border-transparent text-zinc-500 hover:text-zinc-900"
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
