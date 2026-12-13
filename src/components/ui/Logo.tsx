import Link from "next/link";

export function LogoMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#4f46e5" />
      {/* A token dropping into a till slot */}
      <circle cx="16" cy="12.5" r="6" fill="none" stroke="#fff" strokeWidth="2.2" />
      <path d="M13.6 12.5h4.8M16 10.1v4.8" stroke="#c7d2fe" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M8.5 23.5h15" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600">
      <LogoMark />
      <span className="text-[17px] font-semibold tracking-tight text-zinc-900">Tokentill</span>
    </Link>
  );
}
