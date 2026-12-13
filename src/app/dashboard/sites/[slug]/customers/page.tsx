import Link from "next/link";
import { Badge, Card } from "@/components/ui/primitives";
import { loadSite, num, timeAgo, usd } from "@/lib/dashboardData";

export default async function CustomersPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { site } = await loadSite(slug);
  const unit = site.project.creditUnitName;
  return (
    <Card>
      {site.customerList.length === 0 ? (
        <div className="px-5 py-14 text-center">
          <div className="font-medium text-zinc-900">No customers yet</div>
          <p className="mx-auto mt-1 max-w-sm text-sm text-zinc-500">
            Customers appear here when a user of {site.project.domain} buys {unit.toLowerCase()} or makes their first request.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead className="border-b border-zinc-200 text-zinc-500">
              <tr>
                <th className="px-5 py-3 font-medium">Customer</th>
                <th className="px-3 py-3 font-medium">Currency</th>
                <th className="px-3 py-3 text-right font-medium">Balance</th>
                <th className="px-3 py-3 text-right font-medium">Used</th>
                <th className="px-3 py-3 text-right font-medium">Paid</th>
                <th className="px-3 py-3 font-medium">Status</th>
                <th className="px-5 py-3 text-right font-medium">Since</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {site.customerList.map((c) => (
                <tr key={c.id} className="hover:bg-zinc-50">
                  <td className="px-5 py-3">
                    <Link href={`/dashboard/sites/${slug}/customers/${c.id}`} className="block min-w-0 hover:underline">
                      <span className="block truncate font-medium text-zinc-900">{c.email}</span>
                      <span className="block truncate font-mono text-xs text-zinc-500">{c.externalUserId}</span>
                    </Link>
                  </td>
                  <td className="px-3 py-3 uppercase text-zinc-600">{c.currency}</td>
                  <td className="px-3 py-3 text-right font-medium tabular-nums text-zinc-900">{num(c.remaining)}</td>
                  <td className="px-3 py-3 text-right tabular-nums text-zinc-600">{num(c.creditsUsed)}</td>
                  <td className="px-3 py-3 text-right tabular-nums text-zinc-600">{usd(c.totalPaidUsd)}</td>
                  <td className="px-3 py-3">
                    {c.status === "revoked" ? (
                      <Badge tone="red">Revoked</Badge>
                    ) : c.remaining === 0 ? (
                      <Badge tone="amber">No credits</Badge>
                    ) : (
                      <Badge tone="green">Active</Badge>
                    )}
                    {(c.riskFlags?.length ?? 0) > 0 && (
                      <span className="ml-1.5">
                        <Badge tone="red">Flagged</Badge>
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-3 text-right text-zinc-500">{timeAgo(c.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
