"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Plus } from "lucide-react";

export interface NavSite {
  slug: string;
  name: string;
  domain: string;
  faviconUrl: string;
  tone: "green" | "indigo" | "amber";
}

const DOT: Record<NavSite["tone"], string> = {
  green: "bg-emerald-500",
  indigo: "bg-indigo-500",
  amber: "bg-amber-400",
};

export function SideNav({ sites }: { sites: NavSite[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Websites" className="space-y-0.5">
      <Link
        href="/dashboard"
        aria-current={path === "/dashboard" ? "page" : undefined}
        className={`block rounded-md px-2 py-1.5 text-[13px] font-medium ${
          path === "/dashboard" ? "bg-zinc-200/70 text-zinc-900" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
        }`}
      >
        All websites
      </Link>
      <div className="pt-4 pb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Websites</div>
      {sites.map((s) => {
        const active = path.startsWith(`/dashboard/sites/${s.slug}`);
        return (
          <Link
            key={s.slug}
            href={`/dashboard/sites/${s.slug}`}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] ${
              active ? "bg-zinc-200/70 font-medium text-zinc-900" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={s.faviconUrl} alt="" width={16} height={16} className="h-4 w-4 flex-none rounded" />
            <span className="min-w-0 flex-1 truncate">{s.name}</span>
            <span className={`h-1.5 w-1.5 flex-none rounded-full ${DOT[s.tone]}`} aria-hidden="true" />
          </Link>
        );
      })}
      <Link
        href="/dashboard/new"
        className="mt-1 flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
      >
        <Plus className="h-4 w-4" aria-hidden="true" /> Add website
      </Link>
    </nav>
  );
}
