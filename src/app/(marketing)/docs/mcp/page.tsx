import Link from "next/link";
import { CodeBlock } from "@/components/ui/CodeBlock";
import { getRequestOrigin } from "@/lib/origin";

export const metadata = { title: "Connect AI agents (MCP)" };

const SECTIONS = [
  { id: "endpoint", label: "Endpoint & auth" },
  { id: "claude-code", label: "Claude Code" },
  { id: "json-config", label: "Cursor & other clients" },
  { id: "curl", label: "Try it with curl" },
  { id: "tools", label: "Tools" },
];

const TOOL_LIST: Array<{ name: string; args: string; desc: string }> = [
  { name: "get_website", args: "{}", desc: "Name, slug, credit unit and price, priced models, packs and plans." },
  { name: "get_prices", args: "{ country?, currency? }", desc: "Pack and plan prices for a buyer, with regional discounts applied." },
  { name: "get_balance", args: "{ userId }", desc: "A user's remaining credits, free credits, plan and auto top-up." },
  { name: "estimate_cost", args: "{ modelId, inputTokens, outputTokens }", desc: "Credits and USD a model call would cost. Charges nothing." },
  { name: "meter_usage", args: "{ userId, modelId, inputTokens, outputTokens, idempotencyKey? }", desc: "Deducts credits and records a Stripe meter event, same as POST /api/v1/meter." },
  { name: "create_checkout_link", args: "{ userId? | email?, packId?, planId?, country?, currency? }", desc: "A Stripe Checkout link to buy a pack or subscribe to a plan." },
];

function H2({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="scroll-mt-24 border-t border-zinc-200 pt-10 text-2xl font-semibold tracking-tight text-zinc-900 first:border-0 first:pt-0">
      {children}
    </h2>
  );
}

function P({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 leading-relaxed text-zinc-600">{children}</p>;
}

function C({ children }: { children: React.ReactNode }) {
  return <code className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[0.85em] text-zinc-800">{children}</code>;
}

export default async function McpDocsPage() {
  const origin = await getRequestOrigin();
  const endpoint = `${origin}/api/mcp`;
  return (
    <div className="mx-auto grid max-w-6xl gap-12 px-5 py-14 lg:grid-cols-[200px_1fr]">
      <aside className="hidden lg:block">
        <nav aria-label="On this page" className="sticky top-24">
          <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">MCP</div>
          <ul className="mt-3 space-y-1.5 text-sm">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="text-zinc-600 hover:text-zinc-900">
                  {s.label}
                </a>
              </li>
            ))}
            <li className="pt-2">
              <Link href="/docs" className="text-zinc-400 hover:text-zinc-900">
                ← All documentation
              </Link>
            </li>
          </ul>
        </nav>
      </aside>

      <article className="min-w-0 max-w-3xl space-y-4">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight text-zinc-900">Connect AI agents (MCP)</h1>
          <P>
            Tokentill runs a remote <a href="https://modelcontextprotocol.io" className="font-medium text-indigo-600 hover:underline">Model Context Protocol</a> server,
            so agents like Claude Code, Claude Desktop and Cursor can look up prices and balances, estimate what a model
            call costs, meter usage and create checkout links for your website, without you writing glue code.
          </P>
        </div>

        <H2 id="endpoint">Endpoint & auth</H2>
        <P>
          Endpoint: <C>{endpoint}</C> (Streamable HTTP, stateless JSON responses).
        </P>
        <P>
          Authenticate with your website&apos;s <strong className="text-zinc-800">secret key</strong> from the
          <strong className="text-zinc-800"> Install</strong> tab in the dashboard, sent as
          {" "}<C>Authorization: Bearer rk_proj_...</C> (or <C>x-api-key: rk_proj_...</C>). Every tool acts on the website
          that key belongs to. Listing tools works without a key; calling them does not.
        </P>
        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-900">
          The secret key can charge your users&apos; credits. Keep it in your agent&apos;s config or your server&apos;s
          environment, never in browser or mobile client code, and don&apos;t commit it to a repository. If it leaks,
          rotate it from the dashboard.
        </div>

        <H2 id="claude-code">Claude Code</H2>
        <P>Add the server once from your terminal:</P>
        <CodeBlock
          title="Terminal"
          code={`claude mcp add --transport http tokentill ${endpoint} --header "Authorization: Bearer rk_proj_..."`}
        />
        <P>
          Then ask, for example, &ldquo;how many credits would 2,000 input and 500 output tokens on gpt-4o-mini cost?&rdquo;
          and Claude will call <C>estimate_cost</C>.
        </P>

        <H2 id="json-config">Cursor & other clients</H2>
        <P>
          Clients that take a JSON config (Cursor&apos;s <C>.cursor/mcp.json</C>, Claude Desktop, Windsurf and others) use
          this shape:
        </P>
        <CodeBlock
          title="mcp.json"
          code={JSON.stringify(
            {
              mcpServers: {
                tokentill: {
                  type: "http",
                  url: endpoint,
                  headers: { Authorization: "Bearer rk_proj_..." },
                },
              },
            },
            null,
            2
          )}
        />

        <H2 id="curl">Try it with curl</H2>
        <P>List the tools:</P>
        <CodeBlock
          title="tools/list"
          code={`curl -X POST ${endpoint} \\
  -H "Content-Type: application/json" \\
  -H "Accept: application/json, text/event-stream" \\
  -H "Authorization: Bearer rk_proj_..." \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`}
        />
        <P>Call one:</P>
        <CodeBlock
          title="tools/call"
          code={`curl -X POST ${endpoint} \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer rk_proj_..." \\
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get_balance","arguments":{"userId":"user_123"}}}'`}
        />

        <H2 id="tools">Tools</H2>
        <P>
          Each tool returns its result as JSON text. Failures (an unpriced model, an empty balance, a Stripe error) come
          back with <C>isError: true</C> and a message the agent can read.
        </P>
        <div className="mt-4 overflow-x-auto rounded-lg border border-zinc-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-zinc-500">
              <tr>
                <th className="px-4 py-2 font-medium">Tool</th>
                <th className="px-4 py-2 font-medium">What it does</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {TOOL_LIST.map((t) => (
                <tr key={t.name} className="align-top">
                  <td className="px-4 py-3">
                    <div className="font-mono text-zinc-900">{t.name}</div>
                    <div className="mt-1 font-mono text-xs text-zinc-500">{t.args}</div>
                  </td>
                  <td className="px-4 py-3 text-zinc-600">{t.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <P>
          <C>meter_usage</C> behaves exactly like the <Link href="/docs#metering-api" className="font-medium text-indigo-600 hover:underline">metering API</Link>:
          it returns HTTP-style errors such as <C>insufficient_credits</C> (with a <C>topupUrl</C>) or <C>usage_limit</C>. Pass an
          {" "}<C>idempotencyKey</C> so a retried call never charges twice.
        </P>
      </article>
    </div>
  );
}
