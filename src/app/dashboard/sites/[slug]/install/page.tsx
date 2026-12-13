import { CheckCircle2, Circle } from "lucide-react";
import { CheckInstallButton, ConnectionWatcher, SecretKey, WidgetPreview } from "@/components/dashboard/InstallClient";
import { CodeBlock } from "@/components/ui/CodeBlock";
import { Alert, Card, CardHeader } from "@/components/ui/primitives";
import { loadSite, timeAgo } from "@/lib/dashboardData";
import { getRequestOrigin } from "@/lib/origin";

function Step({ done, title, children }: { done: boolean; title: string; children?: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      {done ? (
        <CheckCircle2 className="mt-0.5 h-5 w-5 flex-none text-emerald-600" aria-hidden="true" />
      ) : (
        <Circle className="mt-0.5 h-5 w-5 flex-none text-zinc-300" aria-hidden="true" />
      )}
      <div className="min-w-0">
        <div className="text-sm font-medium text-zinc-900">
          {title}
          <span className="sr-only">{done ? " (done)" : " (not yet)"}</span>
        </div>
        {children && <div className="mt-0.5 text-[13px] text-zinc-500">{children}</div>}
      </div>
    </li>
  );
}

export default async function InstallPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const { slug } = await params;
  const { created } = await searchParams;
  const { site } = await loadSite(slug);
  const origin = await getRequestOrigin();
  const p = site.project;
  const inst = p.installation ?? {};
  const widgetSeen = !!inst.lastSeenAt;
  const serverSeen = !!inst.lastApiCallAt;
  const connected = site.status === "connected";

  const snippet = `<script src="${origin}/api/embed.js"
        data-project="${p.slug}"
        data-user="USER_ID_FROM_YOUR_APP"
        async></script>`;
  const meter = `curl -X POST ${origin}/api/v1/meter \\
  -H "x-api-key: $RAILKIT_SECRET_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"userId":"user_123","modelId":"${p.selectedModelIds[0] ?? "gemini-3.1-flash-lite"}","inputTokens":1200,"outputTokens":350}'`;
  const node = `// After your AI call returns
const res = await fetch("${origin}/api/v1/meter", {
  method: "POST",
  headers: {
    "x-api-key": process.env.RAILKIT_SECRET_KEY,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    userId: user.id,
    modelId: "${p.selectedModelIds[0] ?? "gemini-3.1-flash-lite"}",
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
  }),
});
if (res.status === 402) {
  // Out of credits: ask the user to top up
  const { topupUrl } = await res.json();
}`;

  return (
    <div className="space-y-6">
      <ConnectionWatcher connected={connected} />
      {created && (
        <Alert tone="green">
          {p.name} is set up in Stripe. Finish the two steps below to start billing.
        </Alert>
      )}

      <Card>
        <CardHeader
          title="Connection status"
          description={connected ? "Your site is talking to Tokentill." : "Waiting for your site to call Tokentill…"}
        />
        <div className="grid gap-6 p-5 md:grid-cols-[1fr_auto]">
          <ol className="space-y-4">
            <Step done title="Website created">Stripe meter, product and prices are ready.</Step>
            <Step done={widgetSeen || !!inst.verifiedAt} title="Widget installed">
              {widgetSeen
                ? `Last loaded ${timeAgo(inst.lastSeenAt)}${inst.lastSeenOrigin ? ` on ${inst.lastSeenOrigin}` : ""}.`
                : inst.verifiedAt
                  ? `Snippet found on your homepage ${timeAgo(inst.verifiedAt)}.`
                  : "Not seen yet."}
            </Step>
            <Step done={serverSeen} title="Usage reported from your server">
              {serverSeen ? `Last API call ${timeAgo(inst.lastApiCallAt)}.` : "No API calls with your secret key yet."}
            </Step>
          </ol>
          <div className="md:w-72">
            <CheckInstallButton slug={p.slug} domain={p.domain} />
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="1. Add the widget to your site"
          description="Paste before </body> on pages where signed-in users should see their balance. Replace the user ID with your own user's ID."
          action={<WidgetPreview slug={p.slug} />}
        />
        <div className="space-y-3 p-5">
          <CodeBlock title="HTML" code={snippet} />
          <p className="text-xs text-zinc-500">
            Prefer your own button? Add <code className="font-mono">data-pill=&quot;false&quot;</code> and call{" "}
            <code className="font-mono">window.Tokentill.open()</code>.
          </p>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="2. Report usage from your server"
          description="Send the token counts after each AI call. Tokentill deducts credits and returns 402 when a user has none left."
        />
        <div className="space-y-4 p-5">
          <div>
            <div className="mb-1.5 text-[13px] font-medium text-zinc-800">Secret key</div>
            <SecretKey value={p.apiKey} />
            <p className="mt-1.5 text-xs text-zinc-500">
              Keep this on your server (for example as <code className="font-mono">RAILKIT_SECRET_KEY</code>). Never put it in
              browser code.
            </p>
          </div>
          <CodeBlock title="Node.js" code={node} />
          <CodeBlock title="cURL" code={meter} />
        </div>
      </Card>
    </div>
  );
}
