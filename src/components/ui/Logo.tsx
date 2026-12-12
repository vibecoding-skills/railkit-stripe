import Link from "next/link";

export function LogoMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#4f46e5" />
      <path d="M11 7v18M21 7v18" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M8 12h16M8 20h16" stroke="#c7d2fe" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600">
      <LogoMark />
      <span className="text-[17px] font-semibold tracking-tight text-zinc-900">RailKit</span>
    </Link>
  );
}
