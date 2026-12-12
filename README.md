# RailKit — Multi-Tenant AI Token Valuation & Stripe Billing Platform

> **Built for Stripe × The Product Folks: *Make It Count* (2026)**  
> **Tracks:** Usage-Based · Cross-Border · Micro-Transactions

- **Live App (Google Cloud Run):** https://railkit-125289539446.asia-south1.run.app
- **Proposal:** [PROPOSAL.md](./PROPOSAL.md)
- **Architecture & Analysis:** [ARCHITECTURE_AND_ANALYSIS.md](./ARCHITECTURE_AND_ANALYSIS.md)

---

## What RailKit Does

**RailKit** lets **any live SaaS or AI website** onboard in 60 seconds, value its AI tokens against real model costs & target margins, drop a **1-line Checkout & Token Widget** onto its own site, and meter usage on **Stripe Billing** — without giving up 6%+ of revenue or customer ownership to a third-party Merchant of Record.

### Core Capabilities
1. **Onboard Any Live Website (`POST /api/projects/onboard`):**
   - Enter any website URL (e.g., `https://eqdoc.com`, `https://yourapp.ai`).
   - RailKit fetches the site's metadata & favicon, mints a project API key (`rk_proj_...`), and provisions live **Stripe Billing Meters**, **Products**, **Multi-Currency Credit Pack Prices (USD / EUR / GBP / INR)**, **Metered Overage Prices**, **Geo-PPP Promo Codes**, and **Usage Alerts**.
2. **Real-Time AI Token Valuation Engine (`POST /api/v1/tokens/value`):**
   - Built-in 2026 model cost catalog (`gemini-3.1-flash-lite`, `gemini-3.8-flash`, `gpt-4o-mini`, `gpt-4o`, `claude-3.7-sonnet`).
   - Adjust target gross margin % → computes exact customer rate per 1M input/output tokens, credits per 1K tokens, and profit per pack.
3. **Drop-In Integration for Any External Website (CORS-Enabled):**
   - **1-Line Embed Widget:** `<script src="https://railkit-125289539446.asia-south1.run.app/api/embed.js" data-project="your-slug" data-user="user_123"></script>`
   - **White-Labeled Hosted Checkout Page (`/p/[slug]`):** Branded with the onboarded website's favicon, domain, region switcher (US USD / EU EUR / India INR+PPP), transparent token-per-pack breakdown, and India RBI/FEMA export-compliant Stripe Checkout.
   - **Public Metering API (`POST /api/v1/meter`):** Authenticates via `x-api-key: rk_proj_...`, values `{ modelId, inputTokens, outputTokens }` in `<5ms`, deducts prepaid credits (or returns **HTTP `402 Payment Required`** with an instant `topupUrl`), and emits idempotent **`stripe.billing.meterEvents.create`** calls.
4. **Full Stripe Billing Lifecycle:**
   - **Stripe Credit Grants**, **Flexible Metered Subscriptions**, **Upcoming Invoice Previews (`invoices.createPreview`)**, **30-Day Test Clock Advancement (`testHelpers.testClocks.advance`)**, and **Stripe Customer Portal**.

---

## Quick API Example (Any Website Backend)

```bash
curl -X POST https://railkit-125289539446.asia-south1.run.app/api/v1/meter \
  -H "Content-Type: application/json" \
  -H "x-api-key: rk_proj_your_key" \
  -d '{
    "userId": "user_123",
    "modelId": "gemini-3.1-flash-lite",
    "inputTokens": 25000,
    "outputTokens": 4000
  }'
```

## Local Development

```bash
npm install
cp .env.local.example .env.local
# Add STRIPE_SECRET_KEY (sk_test_...) and optional GEMINI_API_KEY
npm run dev
```
