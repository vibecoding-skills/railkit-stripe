# RailKit — AI-Native Monetization & Global Billing OS on Stripe

> **Built for Stripe × The Product Folks: *Make It Count* (2026)**  
> **Tracks:** Usage-Based · Cross-Border · Micro-Transactions

- **Live Founder Dashboard:** https://railkit-125289539446.asia-south1.run.app
- **Live Client AI SaaS Website:** https://railkit-125289539446.asia-south1.run.app/demo-app
- **Full Proposal:** [PROPOSAL.md](./PROPOSAL.md)
- **Technical Architecture & Honest Trade-Offs:** [ARCHITECTURE_AND_ANALYSIS.md](./ARCHITECTURE_AND_ANALYSIS.md)

---

## What RailKit Solves

Global AI and SaaS founders (especially selling cross-border from India into the US and Europe) face a tough trade-off:
- **Raw Stripe** requires 2–3 weeks of glue code across 8+ APIs — and still lacks `<20ms` real-time credit blocking, cryptographic license keys, Purchasing Power Parity (PPP) discounting, LLM COGS vs. Revenue visibility, and automated India RBI/FEMA export guardrails.
- **Third-party Merchants of Record (MoRs)** take **6%+ of ARR**, lock in customer tokens, impose bi-monthly payouts, and carry 120-day payout freeze risk.

**RailKit** delivers a turnkey 5-minute AI monetization & global checkout experience **running 100% natively on the founder's own Stripe account** — zero fund custody, zero lock-in, full B2B enterprise ceiling.

---

## Live Stripe Primitives Orchestrated

1. **Stripe Billing Meters (`billing.meters` + `billing.meterEvents`)** — Sub-cent `unit_amount_decimal` metered usage with UUID idempotency keys.
2. **Stripe Billing Credit Grants (`billing.creditGrants` + `billing.creditBalanceSummary`)** — Priority-ordered prepaid credit burn-down.
3. **Stripe Billing Alerts (`billing.alerts`)** — Usage threshold alerts wired to automated circuit breakers.
4. **Stripe Entitlements (`entitlements.features` + `products.createFeature`)** — Subscription-backed feature flags paired with RailKit's cryptographic License Key & device-cap vault.
5. **Multi-Currency Checkout (`currency_options`: USD, EUR, GBP, INR) + India Export Guardrails** — Enforces mandatory RBI/FEMA export fields (`billing_address_collection: "required"`, non-`IN` ISO-3166 address, explicit service description) for US/EU buyers + auto-applied 40% Geo-PPP Promotion Code for India buyers.
6. **Flexible Billing Mode (`billing_mode: "flexible"`) + Live Invoice Previews (`invoices.createPreview`)** — Real-time upcoming invoice & credit burn-down previews.
7. **Stripe Test Clocks (`testHelpers.testClocks`)** — Fast-forward 30 days live on stage to finalize real USD invoices with Credit Grant burn-down.
8. **Stripe Customer Portal (`billingPortal.sessions`)** — Self-serve billing management.

---

## Live 4-Step Demo Walkthrough

1. **Prompt-to-Stripe (`/`):** Pick a preset (e.g., *VoxDub AI*) or enter any AI SaaS idea → **Gemini (`gemini-3.1-flash-lite`)** generates a hybrid pricing blueprint → click **Provision Live to Stripe Sandbox** to create all Stripe objects live (with direct `Stripe ↗` Dashboard links).
2. **US Cross-Border Checkout (`/demo-app`):** Open the live client storefront in a second tab → select **United States · USD** → complete Stripe Checkout with test card `4242 4242 4242 4242` and a US address → redirects back with a live **License Key (`rk_live_...`)** and **500 Credits ($5.00 Stripe Credit Grant)**.
3. **Real-Time `<5ms` Gatekeeper, AI P&L & HTTP 402 Circuit Breaker:** Run Standard / 10x Burst / Heavy Reasoning AI calls → watch the Credit Fuel Gauge burn down, real Stripe Meter Events stream in, and Shadow COGS vs. Stripe Revenue update live → hit `$0.00` → RailKit's **HTTP 402 Drop-In Paywall** blocks execution → 1-click **$10 USD Stripe Checkout Top-Up** resumes seamlessly.
4. **30-Day Test Clock Invoice (`/`):** Return to the Founder Dashboard → inspect License Keys & US/EU Tax Nexus Radar → click **Fast-Forward 30 Days (Test Clock)** to generate and open the finalized USD Stripe invoice.

---

## Local Development

```bash
npm install
cp .env.local.example .env.local
# Add STRIPE_SECRET_KEY (sk_test_...) and optional GEMINI_API_KEY
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) (Founder Dashboard) and [http://localhost:3000/demo-app](http://localhost:3000/demo-app) (Live Client App).

## Deploy to Google Cloud Run

```bash
gcloud run deploy railkit \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --set-env-vars "STRIPE_SECRET_KEY=sk_test_...,GEMINI_API_KEY=..."
```
