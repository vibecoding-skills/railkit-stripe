import Link from "next/link";
import { BookOpen } from "lucide-react";
import { SideNav, type NavSite } from "@/components/dashboard/SideNav";
import { SignOutButton } from "@/components/dashboard/SignOutButton";
import { SetupAssistant } from "@/components/dashboard/SetupAssistant";
import { Logo } from "@/components/ui/Logo";
import { listSitesForViewer, requireViewer, STATUS_LABEL } from "@/lib/dashboardData";

export const dynamic = "force-dynamic";
export const metadata = { title: { default: "Dashboard", template: "%s · Tokentill" } };

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer();
  const sites: NavSite[] = listSitesForViewer(viewer).map((s) => ({
    slug: s.project.slug,
    name: s.project.name,
    domain: s.project.domain,
    faviconUrl: s.project.faviconUrl,
    tone: STATUS_LABEL[s.status].tone,
  }));
  const testMode = !process.env.STRIPE_SECRET_KEY?.startsWith("sk_live_");

  return (
    <div className="min-h-screen bg-zinc-50">
      {testMode && (
        <div className="bg-amber-400 px-4 py-1 text-center text-xs font-medium text-amber-950">
          Test mode — payments use Stripe&apos;s sandbox. Use card 4242 4242 4242 4242.
        </div>
      )}
      <div className="mx-auto flex max-w-[1400px] flex-col lg:flex-row">
        <aside className="border-b border-zinc-200 bg-zinc-50 lg:sticky lg:top-0 lg:h-screen lg:w-60 lg:flex-none lg:border-b-0 lg:border-r">
          <div className="flex h-full flex-col gap-6 p-4">
            <Logo href="/dashboard" />
            <div className="flex-1 overflow-y-auto">
              <SideNav sites={sites} />
            </div>
            <div className="space-y-0.5 border-t border-zinc-200 pt-3">
              <Link
                href="/docs"
                className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
              >
                <BookOpen className="h-4 w-4" aria-hidden="true" /> Documentation
              </Link>
              <div className="px-2 pb-1 pt-2">
                <div className="truncate text-[13px] font-medium text-zinc-900">{viewer.user.name}</div>
                <div className="truncate text-xs text-zinc-500">
                  {viewer.kind === "operator" ? "Platform operator · all websites" : viewer.user.email}
                </div>
              </div>
              <SignOutButton />
            </div>
          </div>
        </aside>
        <main className="min-w-0 flex-1 px-5 py-8 lg:px-10">{children}</main>
      </div>
      <SetupAssistant />
    </div>
  );
}
