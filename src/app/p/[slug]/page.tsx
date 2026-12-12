import Link from "next/link";
import { getProjectBySlug } from "@/lib/store";
import HostedPortal from "@/components/HostedPortal";

export const dynamic = "force-dynamic";

export default async function ProjectPortalPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    user?: string;
    email?: string;
    session_id?: string;
    canceled?: string;
  }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const project = getProjectBySlug(slug);

  if (!project) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center rk-ambient-bg px-6 text-center">
        <div className="max-w-md rounded-2xl border border-slate-800 rk-surface p-8">
          <h1 className="text-xl font-semibold text-white">
            Portal Not Found
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            No onboarded website matches{" "}
            <code className="font-mono text-indigo-300">/p/{slug}</code>.
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex items-center justify-center rounded-xl bg-indigo-500 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-400"
          >
            Back to RailKit Workspace
          </Link>
        </div>
      </div>
    );
  }

  return (
    <HostedPortal
      project={project}
      initialUserId={sp.user || ""}
      initialEmail={sp.email || ""}
      initialSessionId={sp.session_id || ""}
      initialCanceled={sp.canceled === "1"}
    />
  );
}
