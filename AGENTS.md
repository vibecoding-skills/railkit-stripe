# AGENTS.md: integrating Tokentill

This guide is for AI coding agents (Claude Code, Cursor, Codex, and others) that are adding **Tokentill** to an app. A short section at the end covers working on this repo itself.

## What Tokentill is

Tokentill is prepaid usage billing for AI apps, built on Stripe. The website owner connects their own Stripe account and picks the models they use and their margin. End users then buy credit packs (or monthly plans) through Stripe Checkout. Each LLM call is reported to Tokentill, which values the tokens at the owner's prices, deducts credits, and records a Stripe Billing Meter Event. Users who run out get HTTP 402 and a top-up link.

- API base: `https://railkit-125289539446.asia-south1.run.app` (`https://tokentill.io` is coming soon, so keep the base URL configurable)
- Human docs: [/docs](https://railkit-125289539446.asia-south1.run.app/docs), [/docs/connect-stripe](https://railkit-125289539446.asia-south1.run.app/docs/connect-stripe), [/docs/mcp](https://railkit-125289539446.asia-south1.run.app/docs/mcp)
- SDK: [`sdk/`](sdk/README.md) (`@tokentill/node`, npm publish pending)

## Environment variables in the user's app

| Var | Value | Where |
| --- | --- | --- |
| `TOKENTILL_SECRET_KEY` | `rk_proj_...` (secret key from the Tokentill dashboard) | **Server only.** Never expose it to the browser or commit it. |
| `TOKENTILL_PROJECT` | website slug, e.g. `my-site` | Can be public. It is the widget's `data-project`. |
| `TOKENTILL_WEBHOOK_SECRET` | webhook signing secret (optional) | Server only. |
| `TOKENTILL_BASE_URL` | optional override of the API base | Server only. |

## The 3-step integration

### 1. Add the widget (client)

```html
<script src="https://railkit-125289539446.asia-south1.run.app/api/embed.js"
        data-project="TOKENTILL_PROJECT" data-user="SIGNED_IN_USER_ID" data-email="optional" async></script>
```

Always set `data-user` to the app's own user ID so purchased credits land on the right account. The widget exposes `window.Tokentill.open()`, `.refresh()` and `.setUser(id, email?)`, and fires `railkit:balance` and `railkit:low_balance` window events. `data-pill="false"` hides the floating pill.

### 2. Meter every LLM call (server, secret key)

After each provider call, send the real token counts and the **exact model ID** (it must be one the owner priced).

Plain fetch:

```ts
const res = await fetch(`${process.env.TOKENTILL_BASE_URL ?? "https://railkit-125289539446.asia-south1.run.app"}/api/v1/meter`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "x-api-key": process.env.TOKENTILL_SECRET_KEY!,      // or Authorization: Bearer rk_proj_...
    "Idempotency-Key": requestId,                          // makes retries safe
  },
  body: JSON.stringify({ userId, modelId: "gpt-4o-mini", inputTokens, outputTokens }),
});
const data = await res.json();
if (res.status === 402 || res.status === 429) {
  // blocked: tell the client to open the widget / redirect to data.topupUrl
}
```

With the SDK:

```ts
import { Tokentill } from "@tokentill/node";
const tt = new Tokentill({ apiKey: process.env.TOKENTILL_SECRET_KEY, projectSlug: process.env.TOKENTILL_PROJECT });

const { result, billing } = await tt.withMetering(userId, "gpt-4o-mini", () =>
  openai.chat.completions.create({ model: "gpt-4o-mini", messages })
);
if (billing.blocked) return Response.json({ error: billing.error, topupUrl: billing.topupUrl }, { status: 402 });
```

`meter()` returns `{ blocked: true, ... }` for 402 and 429 instead of throwing. Other errors throw `TokentillError` (`.status`, `.code`).

**Gate before spending tokens (recommended).** Either call `GET /api/v1/balance?userId=...` (with `x-api-key`) first and refuse when `remainingCredits <= 0`, or use the gateway, which checks the balance before forwarding:

- OpenAI: set `baseURL: "https://railkit-125289539446.asia-south1.run.app/api/gateway/openai"`, `defaultHeaders: { "x-railkit-key": TOKENTILL_SECRET_KEY }`, and pass `user: userId` in the body (or an `x-railkit-user` header). Keep the OpenAI key as `apiKey` (BYOK).
- Gemini: `POST https://railkit-125289539446.asia-south1.run.app/api/gateway/gemini` with headers `x-railkit-key`, `x-railkit-user` and `x-gemini-api-key`, and the body `{ model, prompt }` or a raw `contents` array.
- Billing details come back in the `X-Tokentill-*` response headers.

### 3. Handle "out of credits"

When the server sees 402 (`insufficient_credits`), return it to the client. The client then calls `window.Tokentill.open()`, or redirects to the `topupUrl` from the response. After a successful call, call `window.Tokentill.refresh()` so the pill updates. For a custom buy button, use `POST /api/v1/checkout` (`tt.checkout({ userId, packId })`) and redirect to the returned `url`.

## Error codes

| HTTP | `error` | What to do |
| --- | --- | --- |
| 402 | `insufficient_credits` | Show the widget or redirect to `topupUrl`. |
| 402 | `customer_revoked` | The owner blocked this user. Don't retry. |
| 429 | `usage_limit` | Hourly cap. Wait `retryAfterSec` (also the `Retry-After` header). |
| 429 | `budget_exceeded` | Monthly budget used up (set with `POST /api/v1/budget`). |
| 400 | `model_not_priced` | `modelId` isn't priced on this website. The body lists `pricedModels`. Use an exact ID or ask the owner to add it. |
| 400 | `missing_user_id` | Send `userId` (or `email`). |
| 401 | `missing_api_key` / `invalid_api_key` | Check `TOKENTILL_SECRET_KEY`. |
| 409 | `idempotency_key_in_use` (meter) / `idempotency_key_reused` (gateway) | A request with this key is still running, or the gateway already used the key. On `/meter`, a finished key replays the first response (`Idempotent-Replayed: true`). Use a new key for a new request. |

## Endpoints

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| POST | `/api/v1/meter` | secret key | Meter tokens and deduct credits. |
| GET | `/api/v1/balance?userId=` | secret key (or `projectSlug`) | Balance, packs, pricing, `topupUrl`. |
| GET | `/api/v1/prices?projectSlug=&country=&currency=` | public | Regional prices for packs and plans. |
| POST | `/api/v1/checkout` | public (`projectSlug` in body) | Stripe Checkout link `{ url }`. |
| POST | `/api/v1/budget` | secret key | `{ userId, monthlyCredits }` sets a monthly cap (0 removes it). |
| POST | `/api/v1/tokens/value` | secret key | Price tokens without charging. |
| POST | `/api/gateway/openai/chat/completions` | `x-railkit-key` | OpenAI-compatible proxy with billing. |
| POST | `/api/gateway/gemini` | `x-railkit-key` | Gemini proxy with billing. |
| POST | `/api/mcp` | `Authorization: Bearer rk_proj_...` | MCP server (see below). |

## Webhooks

If the owner sets a webhook URL in the dashboard, Tokentill POSTs JSON events `{ id, type, created, website, data }` with the header:

```
Tokentill-Signature: t=<unix>,v1=<hex HMAC-SHA256(secret, "<t>.<rawBody>")>
```

Verify it against the **raw** body, compare in constant time, and reject timestamps older than about 5 minutes. The SDK does all of this:

```ts
const event = Tokentill.verifyWebhook(rawBody, req.headers["tokentill-signature"], process.env.TOKENTILL_WEBHOOK_SECRET!);
```

Events: `credits.purchased`, `balance.low`, `topup.succeeded`, `topup.failed`, `buyer.flagged`, `trial.started`, `test`.

## MCP server

`https://railkit-125289539446.asia-south1.run.app/api/mcp` (Streamable HTTP), with auth `Authorization: Bearer rk_proj_...`. Tools:

- `get_prices`: packs and plans for a country or currency
- `get_balance`: a user's credits
- `estimate_cost`: credits and USD for a model and token counts
- `meter_usage`: charge a user for tokens
- `create_checkout_link`: a Stripe Checkout URL for a user
- `get_website`: the website's config (models, margin, packs)

See [/docs/mcp](https://railkit-125289539446.asia-south1.run.app/docs/mcp).

## Rules for agents

- Keep the secret key on the server. Only `data-project` and `data-user` go to the browser.
- Use the provider's **real** usage numbers. Never estimate tokens when the response includes them.
- Send an `Idempotency-Key` (your request ID) so retries don't double-charge.
- Use exact model IDs the owner priced. On `model_not_priced`, read `pricedModels`.
- Don't hand-roll Stripe Checkout for credits. Use the widget or `/api/v1/checkout`.

---

## Working on this repo

- **Stack:** Next.js 15 App Router, React 19, TypeScript, Tailwind 4, and the `stripe` SDK. Product name is Tokentill; the code still says `railkit` in places (package name, headers like `x-railkit-key`, Stripe metadata), and those stay for compatibility.
- **Layout:** `src/app/api/v1/*` is the public API, `src/app/api/gateway/*` the provider proxies, `src/app/api/embed.js` the widget, `src/app/(marketing)` the landing page and docs, `src/app/dashboard` the owner UI.
- **Logic** lives in `src/lib`: `store.ts` (a JSON file store, no database), `models.ts` (model prices and valuation), `pricing.ts` (regional quotes), `gateway.ts`, `idempotency.ts`, `limits.ts`, `autoTopUp.ts`, `ownerWebhooks.ts`, `webhookHandler.ts` (Stripe webhooks), `stripe.ts`, and `types.ts`.
- **Check types:** `npx tsc --noEmit -p .` (SDK: `cd sdk && npx tsc --noEmit -p tsconfig.json`).
- **Deploy:** Google Cloud Run (`Dockerfile` at the root). Don't deploy, push or publish unless asked.
