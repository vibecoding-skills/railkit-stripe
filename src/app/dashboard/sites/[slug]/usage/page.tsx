import { Badge, Card } from "@/components/ui/primitives";
import { loadSite, num, usd } from "@/lib/dashboardData";
import { modelName } from "@/lib/models";

export default async function UsagePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { site } = await loadSite(slug);
  const rows = site.logs.slice(0, 200);
  return (
    <Card>
      {rows.length === 0 ? (
        <div className="px-5 py-14 text-center">
          <div className="font-medium text-zinc-900">No usage yet</div>
          <p className="mx-auto mt-1 max-w-sm text-sm text-zinc-500">
            Every request your server reports appears here with its tokens, cost and the credits charged.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-[13px]">
            <thead className="border-b border-zinc-200 text-zinc-500">
              <tr>
                <th className="px-5 py-3 font-medium">Time</th>
                <th className="px-3 py-3 font-medium">Customer</th>
                <th className="px-3 py-3 font-medium">Model</th>
                <th className="px-3 py-3 text-right font-medium">Tokens in / out</th>
                <th className="px-3 py-3 text-right font-medium">Credits</th>
                <th className="px-3 py-3 text-right font-medium">Billed</th>
                <th className="px-3 py-3 text-right font-medium">Cost</th>
                <th className="px-5 py-3 font-medium">Stripe meter event</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {rows.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap px-5 py-2.5 text-zinc-500">
                    {new Date(l.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                  </td>
                  <td className="max-w-[160px] truncate px-3 py-2.5 font-mono text-xs text-zinc-800">{l.externalUserId}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-zinc-600">{modelName(l.modelId)}</td>
                  {l.status === "blocked_402" ? (
                    <td colSpan={4} className="px-3 py-2.5 text-right">
                      <Badge tone="red">Blocked with 402 — no credits</Badge>
                    </td>
                  ) : (
                    <>
                      <td className="px-3 py-2.5 text-right tabular-nums text-zinc-600">
                        {num(l.inputTokens)} / {num(l.outputTokens)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium tabular-nums text-zinc-900">{num(l.creditsDeducted)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-zinc-600">{usd(l.billedUsd, 4)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-zinc-600">{usd(l.providerCostUsd, 4)}</td>
                    </>
                  )}
                  <td className="max-w-[180px] truncate px-5 py-2.5 font-mono text-xs text-zinc-500">
                    {l.stripeMeterEventId ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
