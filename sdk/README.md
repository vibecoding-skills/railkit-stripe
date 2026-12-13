# @tokentill/node

Node.js SDK for **[Tokentill](https://railkit-125289539446.asia-south1.run.app)**: prepaid AI usage billing on Stripe.
Your users buy credit packs through Stripe Checkout. You report each LLM call's tokens, and Tokentill prices them at your margin, deducts credits and records a Stripe Billing Meter Event.

- Zero runtime dependencies. Uses global `fetch` and `node:crypto`.
- Node 18+, ESM, fully typed.
- MIT licensed.

## Install

The npm package has not been published yet. Until it is, install it from this repo:

```bash
# from a clone of the repo
npm install ./sdk            # or: cd sdk && npm install && npm run build, then copy the folder
```

The package ships compiled `dist/`, so run `npm run build` inside `sdk/` first (it needs `typescript`).
You can also copy `sdk/src/index.ts` straight into your project, since it is one file.

## Quick start

```ts
import { Tokentill } from "@tokentill/node";

const tt = new Tokentill({
  apiKey: process.env.TOKENTILL_SECRET_KEY,   // rk_proj_..., server-side only
  projectSlug: process.env.TOKENTILL_PROJECT, // your website slug, for prices/checkout
  // baseUrl: "https://tokentill.io",        // optional, defaults to the hosted API
});

const billing = await tt.meter({
  userId: "user_123",
  modelId: "gpt-4o-mini",
  inputTokens: 1200,
  outputTokens: 350,
});

if (billing.blocked) {
  // Out of credits (402) or over a limit (429). Show the top-up widget.
  return res.status(402).json({ error: billing.error, topupUrl: billing.topupUrl });
}
console.log(billing.remainingCredits);
```

## Methods

### `new Tokentill({ apiKey?, projectSlug?, baseUrl?, fetch? })`

| Option | Needed for |
| --- | --- |
| `apiKey` | `meter`, `balance`, `setBudget`, `withMetering`. Your secret key `rk_proj_...`. Never ship it to the browser. |
| `projectSlug` | `prices`, `checkout` (public endpoints). |
| `baseUrl` | Defaults to `https://railkit-125289539446.asia-south1.run.app`. |

### `meter({ userId, modelId, inputTokens, outputTokens, idempotencyKey?, email? })`

`POST /api/v1/meter`. Values the tokens at your website's prices and deducts credits.

- An `Idempotency-Key` header is always sent. If you don't pass one, the SDK makes one with `crypto.randomUUID()`. Pass your own (for example your request ID) so a retry is never charged twice. A repeated key returns the first response, with `replayed: true`.
- **Blocked requests do not throw.** HTTP 402 and 429 resolve to `{ blocked: true, status, error, topupUrl?, retryAfterSec?, ... }`:

| `error` | status | meaning |
| --- | --- | --- |
| `insufficient_credits` | 402 | Balance too low. Show the widget or redirect to `topupUrl`. |
| `customer_revoked` | 402 | You revoked this user. |
| `usage_limit` | 429 | Hourly cap reached. `retryAfterSec` is set. |
| `budget_exceeded` | 429 | The user's monthly budget is used up. |

- Anything else that isn't 2xx throws `TokentillError` with `.status`, `.code` and `.body`. Common codes are `model_not_priced` (400, with `body.pricedModels`), `missing_user_id` (400), `invalid_api_key` / `missing_api_key` (401) and `idempotency_key_in_use` (409, the same key is still running).

On success you get `{ blocked: false, creditsDeducted, remainingCredits, providerCostUsd, billedUsd, marginUsd, stripeMeterEventId, topupUrl, ... }`.

### `withMetering(userId, modelId, fn, opts?)`

Runs `fn`, reads token usage off the result and meters it. Returns `{ result, billing }`.

```ts
const { result, billing } = await tt.withMetering("user_123", "gpt-4o-mini", () =>
  openai.chat.completions.create({ model: "gpt-4o-mini", messages })
);
```

It understands `usage.inputTokens/outputTokens`, OpenAI `usage.prompt_tokens/completion_tokens`, Anthropic/Responses `usage.input_tokens/output_tokens`, and Gemini `usageMetadata.promptTokenCount/candidatesTokenCount`. For anything else, pass `opts.usage: (r) => ({ inputTokens, outputTokens })`. The helper is also exported on its own as `extractUsage(res)`.

This meters *after* the call. To refuse before spending provider tokens, check `balance()` first or use the gateway (below).

### `balance(userId, { country?, currency? })`

`GET /api/v1/balance` with your secret key. Returns `remainingCredits`, `creditsGranted`, `creditsUsed`, `status`, `topupUrl`, plus your website's packs and a regional price quote.

### `prices({ country?, currency? })`

`GET /api/v1/prices?projectSlug=...`. Shows what a buyer in that country pays for each pack and plan, after regional (PPP) discounts.

### `checkout({ userId?, email?, packId?, planId?, country?, currency?, returnUrl?, autoTopUpBelow? })`

`POST /api/v1/checkout`. Creates a Stripe Checkout Session and returns `{ url, sessionId, ... }`. Redirect the buyer to `url`. Pass `planId` for a monthly subscription. Pass `autoTopUpBelow` to save the card and re-buy automatically when the balance drops below that many credits. `returnUrl` must be on your website's domain.

### `setBudget(userId, monthlyCredits)`

`POST /api/v1/budget`. Caps a user's spend per calendar month (UTC). `0` removes the cap. Requests over it get `budget_exceeded`.

### `Tokentill.verifyWebhook(rawBody, signatureHeader, secret, toleranceSec = 300)`

Checks the `Tokentill-Signature` header (`t=<unix>,v1=<hex HMAC-SHA256(secret, "<t>.<rawBody>")>`) in constant time and returns the parsed event `{ id, type, created, website, data }`. Throws `TokentillSignatureError` on a bad signature or a stale timestamp. **Pass the raw body string**, not re-serialized JSON.

Event types: `credits.purchased`, `balance.low`, `topup.succeeded`, `topup.failed`, `buyer.flagged`, `trial.started`, `test`.

```ts
app.post("/webhooks/tokentill", express.raw({ type: "application/json" }), (req, res) => {
  const event = Tokentill.verifyWebhook(req.body.toString("utf8"), req.header("Tokentill-Signature"), process.env.TOKENTILL_WEBHOOK_SECRET!);
  // ...
  res.sendStatus(200);
});
```

`Tokentill.signWebhook(body, secret)` builds a valid header for tests.

See [`examples/meter.ts`](examples/meter.ts) and [`examples/webhook-express.ts`](examples/webhook-express.ts).

## Alternative: the drop-in gateway (no metering code)

Point your existing provider SDK at Tokentill. It checks the balance **before** forwarding, forwards to the provider, then meters the real usage. A user with no credits gets a 402 and the provider is never called.

**OpenAI** (Chat Completions):

```ts
import OpenAI from "openai";

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,                     // your OpenAI key (BYOK)
  baseURL: "https://railkit-125289539446.asia-south1.run.app/api/gateway/openai",
  defaultHeaders: { "x-railkit-key": process.env.TOKENTILL_SECRET_KEY! },
});

await openai.chat.completions.create(
  { model: "gpt-4o-mini", messages, user: "user_123" },    // `user` = who to bill
  { headers: { "x-railkit-user": "user_123" } }            // or pass it as a header
);
```

Billing details come back in the `X-Tokentill-*` response headers (`X-Tokentill-Credits-Deducted`, `X-Tokentill-Credits-Remaining`, ...).

**Gemini**: `POST {baseUrl}/api/gateway/gemini` with headers `x-railkit-key: rk_proj_...`, `x-railkit-user: <userId>` and `x-gemini-api-key: <your key>`, and the body `{ "model": "gemini-2.5-flash", "prompt": "..." }` (or a raw Gemini `contents` array). The response is `{ responseText, usage, billing, ... }`.

## Browser widget

Add one script tag to show the balance pill and the buy-credits sheet:

```html
<script src="https://railkit-125289539446.asia-south1.run.app/api/embed.js"
        data-project="your-site" data-user="USER_ID" data-email="optional" async></script>
```

- `window.Tokentill.open()` opens the purchase sheet (do this when `meter()` returns `blocked`).
- `window.Tokentill.refresh()` re-fetches the balance after metered usage.
- `window.Tokentill.setUser(id, email?)` switches the signed-in user.
- `data-pill="false"` hides the floating pill. `data-country` and `data-currency` override geo pricing.
- Events: `window.addEventListener("railkit:balance", e => e.detail)` and `"railkit:low_balance"`.

## License

MIT
