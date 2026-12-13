# Tokentill: charge your users for AI, at the margin you choose

> Built for **Stripe × The Product Folks: *Make It Count* (2026)**. Tracks: Usage-Based · Cross-Border · Micro-Transactions.
>
> **Live:** https://railkit-125289539446.asia-south1.run.app (Stripe sandbox; use card `4242 4242 4242 4242`)

AI products pay their model providers per token but usually charge users a flat subscription, so heavy users eat the margin. Tokentill sits between your app and the model provider: every request is priced from the **real tokens it used**, converted into credits at **your** margin, deducted from a prepaid balance, and billed through **your own Stripe account** with **your own model keys**. You don't hand revenue to a reseller or a merchant of record.

## Try it in 3 minutes

1. **See it from a user's side:** open [`/pixelmint`](https://railkit-125289539446.asia-south1.run.app/pixelmint). PixelMint is a sample customer site (an AI image studio). Sign in with any email, generate an image, and watch the credit balance drop by what that Gemini call actually cost plus margin. When you run out, the Tokentill widget opens and you can buy a pack through Stripe Checkout in USD, EUR, GBP or INR.
2. **See it from the owner's side:** [sign up](https://railkit-125289539446.asia-south1.run.app/signup), click **Add website**, enter any URL, and set model costs, credit price, pack prices and margin. Tokentill then creates the Stripe objects listed below, gives you a one-line snippet and a secret key, and shows **Connected** as soon as the snippet loads on your site.
3. **Advance time:** on a customer's page in the dashboard, advance their Stripe test clock a month to see usage beyond their credits land on a real invoice.

## How it works

```
your app ──► Tokentill gateway / meter API ──► Gemini or OpenAI (your key)
                 │  tokens used × your price per 1M × 1/(1 − margin) ÷ credit price
                 ├─► deduct credits (402 + top-up link when empty)
                 └─► Stripe Billing meter event (usage beyond credits → invoice)
```

* **Pricing is yours.** You set the cost per 1M input/output tokens for each model (pre-filled from list prices), what a credit is worth, the three pack prices and the target margin. A model you haven't priced is refused before any provider call, so nothing goes unbilled.
* **Built for buyers outside India.** Every pack is priced in 11 currencies (USD, EUR, GBP, JPY, AUD, CAD, SGD, CHF, BRL, MXN, INR) as Stripe `currency_options`, converted at the European Central Bank's daily rate. The widget and checkout page detect the buyer's country and show their currency, with a **Buying from** picker. **Update to today's rates** on the Pricing tab re-creates the Stripe prices at today's rate and archives the old ones.
* **Regional pricing.** Purchasing-power discounts for India, South Asia, Southeast Asia, Latin America, Africa, and Eastern Europe & Central Asia. Each is editable by the owner and applied at checkout with its own Stripe promotion code. Buyers in India always pay in INR, as RBI rules require.
* **Auto top-up.** At checkout a buyer can opt in to have their card saved. When their balance drops below 10% of the pack, Tokentill charges the card off-session for the same pack and adds the credits, before the next request would fail. INR is excluded because Indian cards need an RBI e-mandate for saved-card charges.
* **Your own Stripe account.** Paste a secret or restricted key when adding a website, or later on the Stripe tab. The key is checked against Stripe and stored AES-256-GCM encrypted. Tokentill then creates the meter, prices and coupon in your account and registers a webhook there, so payments settle to you. Without a key, websites run on Tokentill's test account.
* **Free trial and bonus credits.** New users your server reports get free credits that expire (a Stripe promotional credit grant with `expires_at`), with a daily cap against sign-up farming. Owners can give expiring bonus credits. Free credits are spent first.
* **Abuse checks.** Each purchase compares the card's issuing country and the billing address with the country that got a regional discount, and flags one card paying for several accounts. Each payment carries `railkit_country` and `railkit_discount_percent` for a Radar rule. An optional hourly credit cap per buyer returns 429.
* **Low-balance warning.** The widget warns buyers before they run out and fires a `railkit:low_balance` browser event.
* **Safe retries.** Send an `Idempotency-Key` header to `/api/v1/meter`: a repeated key replays the first response, and the key becomes the Stripe meter event identifier, so nothing is counted twice.

## Stripe features used

| Stripe feature | What Tokentill uses it for |
| --- | --- |
| Billing Meters + meter events | Every metered request is a meter event (idempotent per request) |
| Products, Prices with `currency_options` | One price per pack in four currencies; metered price at a fractional cent per credit |
| Checkout | Pack purchases in the buyer's currency, with export-compliant billing address collection |
| PaymentIntents (off-session) + saved cards | Auto top-up when a buyer's balance runs low |
| Credit Grants | Paid credits applied to metered usage, worth exactly the pack's value |
| Subscriptions (flexible billing mode) | Metered subscription so usage beyond credits is invoiced |
| Invoices: `createPreview`, finalize | Upcoming-invoice preview and month-end invoices |
| Test Clocks | Advance a customer a billing period in the dashboard |
| Customer Portal | Users manage payment methods and invoices |
| Coupons + Promotion Codes | Purchasing-power discount per region, created on first use |
| Billing Alerts | Usage threshold alert per website |
| Webhooks (signed) | `checkout.session.completed` fulfilment and refund revocation; registered automatically in owners' own accounts |
| Idempotency | Meter event identifiers from the caller's `Idempotency-Key`; idempotent off-session charges |

## Integrate

```html
<!-- Balance pill + buy-credits sheet on your site -->
<script src="https://railkit-125289539446.asia-south1.run.app/api/embed.js"
        data-project="your-site" data-user="user_123"></script>
```

```bash
# Meter usage from your backend (or route model calls through /api/gateway/*)
curl -X POST https://railkit-125289539446.asia-south1.run.app/api/v1/meter \
  -H "x-api-key: rk_proj_..." -H "Content-Type: application/json" \
  -d '{"userId":"user_123","modelId":"gemini-3.1-flash-lite","inputTokens":25000,"outputTokens":4000}'
```

Drop-in gateways (OpenAI-compatible `/api/gateway/openai/chat/completions` and `/api/gateway/gemini`) meter automatically. Full reference: [`/docs`](https://railkit-125289539446.asia-south1.run.app/docs).

## Run locally

```bash
npm install
cp .env.local.example .env.local   # add STRIPE_SECRET_KEY (sk_test_...) and GEMINI_API_KEY
npm run dev
```

| Variable | Purpose |
| --- | --- |
| `STRIPE_SECRET_KEY` | Stripe sandbox secret key (required) |
| `STRIPE_WEBHOOK_SECRET` | Signing secret for `/api/webhooks/stripe`; unsigned events are rejected |
| `GEMINI_API_KEY`, `OPENAI_API_KEY` | Model keys for the gateways and PixelMint |
| `RAILKIT_ADMIN_TOKEN` | Operator access (`/?admin=<token>`) and session signing |
| `RAILKIT_ENCRYPTION_KEY` | Encrypts owners' Stripe keys and webhook secrets at rest |
| `DATA_DIR` | Where the JSON store lives (a Cloud Storage mount on Cloud Run) |

**Not included:** Stripe Tax isn't available to India-based Stripe accounts, so tax isn't calculated at checkout.

Deployed on Google Cloud Run (`asia-south1`); see the [Dockerfile](./Dockerfile). More background is in [PROPOSAL.md](./PROPOSAL.md) and [ARCHITECTURE_AND_ANALYSIS.md](./ARCHITECTURE_AND_ANALYSIS.md).
