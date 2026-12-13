import Link from "next/link";
import { CodeBlock } from "@/components/ui/CodeBlock";
import { getRequestOrigin } from "@/lib/origin";

export const metadata = { title: "Documentation" };

const SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "add-website", label: "1. Add your website" },
  { id: "connect-stripe", label: "Connect your Stripe account" },
  { id: "ai-agents", label: "AI agents (MCP) & SDK" },
  { id: "widget", label: "2. Install the widget" },
  { id: "metering-api", label: "3. Meter usage" },
  { id: "proxy", label: "Model proxy (optional)" },
  { id: "javascript-api", label: "Widget JavaScript API" },
  { id: "errors", label: "Errors & limits" },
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

export default async function DocsPage() {
  const origin = await getRequestOrigin();
  return (
    <div className="mx-auto grid max-w-6xl gap-12 px-5 py-14 lg:grid-cols-[200px_1fr]">
      <aside className="hidden lg:block">
        <nav aria-label="On this page" className="sticky top-24">
          <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Documentation</div>
          <ul className="mt-3 space-y-1.5 text-sm">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="text-zinc-600 hover:text-zinc-900">
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </aside>

      <article className="min-w-0 max-w-3xl space-y-4">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight text-zinc-900">Documentation</h1>
          <P>
            Tokentill sells your AI usage as prepaid credits. You add a website, install a widget so users
            can see their balance and buy credits, and report usage from your server. Tokentill handles
            pricing, Stripe objects, balances and invoices.
          </P>
        </div>

        <H2 id="overview">Overview</H2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-zinc-600">
          <li><strong className="text-zinc-800">Website</strong> — one product you bill for. Each has a slug, a secret key and its own Stripe meter, product and prices.</li>
          <li><strong className="text-zinc-800">Customer</strong> — one of your users, identified by the user ID you pass to Tokentill (any stable string from your own system).</li>
          <li><strong className="text-zinc-800">Credits</strong> — the unit users buy. You set what a credit is worth; your model costs and margin target decide how many credits each model call costs.</li>
        </ul>

        <H2 id="add-website">1. Add your website</H2>
        <P>
          In the <Link href="/dashboard" className="font-medium text-indigo-600 hover:underline">dashboard</Link>, choose
          <strong className="text-zinc-800"> Add website</strong>, enter your URL, pick the models you call, confirm what
          each costs you per 1M tokens (pre-filled with the provider&apos;s list price), and set a credit value, three pack
          prices and a target gross margin. Tokentill creates a Billing Meter, a product with your three packs, a metered
          price and a regional discount for India in your Stripe account. EUR, GBP and INR amounts use the European
          Central Bank&apos;s latest reference rates.
        </P>
        <P>
          You&apos;ll get a <strong className="text-zinc-800">website slug</strong> (public, used by the widget) and a
          <strong className="text-zinc-800"> secret key</strong> starting with <C>rk_proj_</C> (server only — never put it in
          browser code).
        </P>

        <H2 id="connect-stripe">Connect your Stripe account</H2>
        <P>
          To take real payments, link your own Stripe account with a restricted key, so payments settle to you. Follow the{" "}
          <Link href="/docs/connect-stripe" className="font-medium text-indigo-600 hover:text-indigo-500">
            step-by-step guide
          </Link>
          : create the account, set up exports from India, make the key, link it, test it and go live.
        </P>

        <H2 id="ai-agents">AI agents (MCP) &amp; SDK</H2>
        <P>
          Connect Claude, Cursor or any MCP client to your website&apos;s billing with the{" "}
          <Link href="/docs/mcp" className="font-medium text-indigo-600 hover:text-indigo-500">
            Tokentill MCP server
          </Link>
          , or use the TypeScript SDK and the AGENTS.md guide in the{" "}
          <a href="https://github.com/vibecoding-skills/railkit-stripe" className="font-medium text-indigo-600 hover:text-indigo-500">
            GitHub repository
          </a>
          .
        </P>

        <H2 id="widget">2. Install the widget</H2>
        <P>
          Add this tag to every page where signed-in users should see their balance, and fill in your user&apos;s ID. The
          widget shows a balance pill and a purchase sheet that opens Stripe Checkout.
        </P>
        <CodeBlock
          title="HTML"
          code={`<script src="${origin}/api/embed.js"
        data-project="YOUR_WEBSITE_SLUG"
        data-user="USER_ID_FROM_YOUR_APP"
        data-email="user@example.com"
        async></script>`}
        />
        <P>
          After paying, users land on a Tokentill receipt page with their new balance and a button back to the page they
          came from. Your dashboard marks the website as <strong className="text-zinc-800">Connected</strong> as soon as the
          widget loads on your domain. You can also run <strong className="text-zinc-800">Check installation</strong> from
          the Install tab, which looks for the tag on your homepage.
        </P>

        <H2 id="metering-api">3. Meter usage</H2>
        <P>
          After each AI call, report the tokens from your server. Tokentill converts them to credits using the model&apos;s
          price and your margin, deducts them from the user&apos;s balance and sends a meter event to Stripe. If the user
          has no credits left, nothing is deducted and you get <C>402</C>.
        </P>
        <CodeBlock
          title="POST /api/v1/meter"
          code={`curl -X POST ${origin}/api/v1/meter \\
  -H "x-api-key: rk_proj_YOUR_SECRET_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "userId": "user_123",
    "modelId": "gemini-3.1-flash-lite",
    "inputTokens": 1200,
    "outputTokens": 350
  }'`}
        />
        <P>A successful response includes what was charged and what&apos;s left:</P>
        <CodeBlock
          title="200 OK"
          code={`{
  "ok": true,
  "userId": "user_123",
  "creditsDeducted": 3,
  "remainingCredits": 9997,
  "topupUrl": "${origin}/p/YOUR_WEBSITE_SLUG?user=user_123"
}`}
        />
        <P>
          <C>modelId</C> is required and must be one of the models you priced for this website. Requests for other models
          get <C>400 model_not_priced</C> so you never serve usage you haven&apos;t priced.
        </P>
        <P>
          To check a balance before starting expensive work, call <C>GET /api/v1/balance?userId=user_123</C> with the same
          <C>x-api-key</C> header.
        </P>

        <H2 id="proxy">Model proxy (optional)</H2>
        <P>
          Instead of reporting tokens yourself, send requests through Tokentill&apos;s OpenAI-compatible endpoint. Tokentill
          checks the balance first, forwards the call with your provider key, reads the token usage from the response and
          meters it.
        </P>
        <CodeBlock
          title="Node.js (openai SDK)"
          code={`import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  baseURL: "${origin}/api/gateway/openai",
  defaultHeaders: { "x-railkit-key": process.env.RAILKIT_SECRET_KEY },
});

await client.chat.completions.create({
  model: "gpt-4o-mini",
  messages: [{ role: "user", content: "Hello" }],
  user: "user_123", // Tokentill bills this user
});`}
        />

        <H2 id="javascript-api">Widget JavaScript API</H2>
        <P>
          The widget exposes <C>window.Tokentill</C> so you can use your own buttons. Add <C>data-pill=&quot;false&quot;</C> to
          hide the floating pill.
        </P>
        <CodeBlock
          title="JavaScript"
          code={`window.Tokentill.open();                 // open the purchase sheet
await window.Tokentill.refresh();        // reload the balance after usage
await window.Tokentill.setUser(id, email); // after sign-in / sign-out

window.addEventListener("railkit:balance", (e) => {
  console.log(e.detail.remainingCredits);
});`}
        />

        <H2 id="errors">Errors &amp; limits</H2>
        <div className="mt-4 overflow-hidden rounded-xl border border-zinc-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-zinc-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Meaning</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-zinc-700">
              <tr><td className="px-4 py-2.5 font-mono">401</td><td className="px-4 py-2.5">Missing or invalid secret key.</td></tr>
              <tr><td className="px-4 py-2.5 font-mono">402</td><td className="px-4 py-2.5">The user has no credits. The body includes <C>topupUrl</C>; send the user there or call <C>Tokentill.open()</C>.</td></tr>
              <tr><td className="px-4 py-2.5 font-mono">404</td><td className="px-4 py-2.5">Unknown website slug.</td></tr>
            </tbody>
          </table>
        </div>
        <P>Payments run in Stripe test mode while Tokentill is in beta: use card 4242 4242 4242 4242 with any future date and CVC.</P>
      </article>
    </div>
  );
}
