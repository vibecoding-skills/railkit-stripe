/** Legacy region codes from the first widget; new code uses ISO country codes. */
export type RegionCode = "US" | "EU" | "IN";

/** Snapshot of USD exchange rates (units of each currency per 1 USD). */
export interface FxRates {
  base: "USD";
  /** Units per 1 USD, keyed by upper-case code. EUR, GBP and INR are always present. */
  rates: { EUR: number; GBP: number; INR: number } & Record<string, number>;
  /** Reference date published by the source. */
  date: string;
  source: string;
  fetchedAt: string;
}

/** What one model costs the website owner, in USD per 1M tokens. */
export interface ModelPrice {
  inputPer1MUsd: number;
  outputPer1MUsd: number;
}

export interface StripeAccountStatus {
  configured: boolean;
  connected: boolean;
  accountId: string | null;
  displayName: string | null;
  country: string | null;
  defaultCurrency: string | null;
  livemode: boolean;
  exportGuardrailsActive: boolean;
  error?: string;
}

export interface CreditPack {
  id: string;
  name: string;
  credits: number;
  priceUsd: number;
  priceEur: number;
  priceGbp: number;
  priceInr: number;
  /** Price in each currency, in major units, keyed by lower-case code. */
  prices?: Record<string, number>;
  stripePriceId?: string;
}

/** A monthly subscription that includes credits each period. */
export interface Plan {
  id: string;
  name: string;
  priceUsd: number;
  monthlyCredits: number;
  /** Price in each currency (major units). */
  prices: Record<string, number>;
  stripePriceId: string;
  active: boolean;
  createdAt: string;
}

/** A purchasing-power discount for buyers in a group of countries. */
export interface RegionalPrice {
  id: string;
  name: string;
  countries: string[];
  percentOff: number;
  couponId?: string;
  promoCodeId?: string;
  /** percentOff the coupon was created with (a new coupon is made when it changes). */
  couponPercent?: number;
}

/** The website owner's own Stripe account, when they connected one. */
export interface StripeConnection {
  accountId: string;
  accountName: string;
  country: string | null;
  livemode: boolean;
  keyType: "secret" | "restricted";
  keyLast4: string;
  /** AES-GCM encrypted API key. Never sent to any client. */
  keyEnc: string;
  webhookEndpointId?: string;
  /** AES-GCM encrypted webhook signing secret. */
  webhookSecretEnc?: string;
  connectedAt: string;
}

export interface RiskFlag {
  type: "country_mismatch" | "shared_card" | "usage_spike";
  at: string;
  sessionId?: string;
  /** Country the buyer chose (or was detected) at checkout. */
  claimedCountry?: string;
  cardCountry?: string;
  billingCountry?: string;
  discountPercent?: number;
  /** For shared_card: other buyers (external IDs) who paid with the same card. */
  otherUsers?: string[];
  detail: string;
}

/** Free or bonus credits that expire (trial, goodwill). Used before paid credits. */
export interface PromoGrant {
  source: "trial" | "bonus" | "plan";
  credits: number;
  /** How many of these credits have been spent. */
  used: number;
  grantedAt: string;
  expiresAt: string;
  stripeGrantId?: string;
  note?: string;
}

export interface AutoTopUp {
  enabled: boolean;
  packId: string;
  credits: number;
  /** Charged amount in Stripe minor units, as paid at checkout (discount included). */
  amountMinor: number;
  currency: string;
  paymentMethodId: string;
  thresholdCredits: number;
  pendingSince?: string;
  lastChargedAt?: string;
  lastPaymentIntentId?: string;
  count?: number;
  lastError?: string;
}

export interface ProjectStripeResources {
  meterId: string;
  meterEventName: string;
  productId: string;
  meteredPriceId: string;
  couponId: string;
  promoCodeId: string;
  promoCode: string;
  alertId: string | null;
  alertStatus: "active" | "skipped";
  alertNote?: string;
  dashboardLinks: {
    meter: string;
    product: string;
    coupon: string;
    billing: string;
  };
}

export interface User {
  id: string;
  email: string;
  name: string;
  /** scrypt$<saltHex>$<hashHex> */
  passwordHash: string;
  createdAt: string;
}

/** Public view of a user (never includes the password hash). */
export interface PublicUser {
  id: string;
  email: string;
  name: string;
}

export interface ProjectInstallation {
  /** Last time the embed widget or public API was called from the customer's site. */
  lastSeenAt?: string;
  lastSeenOrigin?: string;
  /** Last time the customer's server called the metering API with the secret key. */
  lastApiCallAt?: string;
  /** Last time Tokentill found the embed snippet on the customer's homepage. */
  verifiedAt?: string;
  lastCheckAt?: string;
  lastCheckResult?: "found" | "not_found" | "unreachable";
}

export interface Project {
  id: string;
  /** Account that owns this website. Unset for legacy/operator projects. */
  ownerId?: string;
  installation?: ProjectInstallation;
  slug: string;
  name: string;
  websiteUrl: string;
  domain: string;
  description: string;
  faviconUrl: string;
  apiKey: string;
  apiKeyMasked?: string;
  createdAt: string;
  creditUnitName: string;
  creditPriceUsd: number;
  targetMarginPercent: number;
  selectedModelIds: string[];
  geoPppDiscountPercent: number;
  /** Owner-set token costs per model (USD / 1M). Overrides provider list prices. */
  modelPrices?: Record<string, ModelPrice>;
  /** Exchange rates used when this website's Stripe prices were created. */
  fx?: FxRates;
  packs: CreditPack[];
  stripe: ProjectStripeResources;
  /** Purchasing-power discounts by country group. Defaults apply when unset. */
  regionalPricing?: RegionalPrice[];
  /** Shared demo website: owners can look but not change it (operators can). */
  demoLocked?: boolean;
  /** Monthly plans with included credits. */
  plans?: Plan[];
  /** Where Tokentill sends signed events for this website. */
  ownerWebhook?: {
    url: string;
    secretEnc: string;
    createdAt: string;
    deliveries?: Array<{ id: string; type: string; at: string; ok: boolean; status?: number; error?: string }>;
  };
  /** When model costs were last synced to providers' list prices. */
  modelPricesSyncedAt?: string;
  /** Free credits each new user gets (0/unset = no trial). */
  trialCredits?: number;
  /** Days until unused trial credits expire. */
  trialExpiryDays?: number;
  /** Most trials granted per day, against sign-up farming. */
  trialMaxPerDay?: number;
  /** Most credits one buyer may use in an hour (0 or unset = no limit). */
  maxCreditsPerUserPerHour?: number;
  /** Currencies buyers may pay in (lower-case). USD and INR are always on. Unset = all. */
  enabledCurrencies?: string[];
  /** Set when the owner connected their own Stripe account. */
  stripeConnection?: StripeConnection;
}

export interface FinalizedInvoiceSummary {
  id: string;
  number: string | null;
  status: string | null;
  currency: string;
  amountDue: number;
  total: number;
  subtotal: number;
  hostedInvoiceUrl: string | null;
  invoicePdf: string | null;
  dashboardUrl: string;
  finalizedAt: string;
}

export interface ProjectCustomer {
  id: string;
  projectId: string;
  externalUserId: string;
  email: string;
  name: string;
  /** Legacy region or ISO country code of the buyer. */
  region: string;
  country?: string;
  currency: string;
  autoTopUp?: AutoTopUp;
  /** The buyer's monthly plan, if subscribed. */
  plan?: {
    planId: string;
    name: string;
    status: "active" | "canceled";
    currentPeriodEnd: string;
    subscriptionId?: string;
  };
  /** Most credits this user may spend per calendar month (set by the website's server). */
  monthlyBudgetCredits?: number;
  /** Last balance.low webhook for this user. */
  lowBalanceNotifiedAt?: string;
  /** Trial and bonus credits (also counted in creditsGranted). */
  promos?: PromoGrant[];
  /** Possible abuse found at payment time. */
  riskFlags?: RiskFlag[];
  /** Stripe card fingerprints this buyer has paid with. */
  cardFingerprints?: string[];
  stripeCustomerId: string;
  testClockId?: string;
  subscriptionId?: string;
  creditsGranted: number;
  creditsUsed: number;
  /** Credits removed by an admin (e.g. "Set Balance to 0"); kept separate so purchase history stays intact. */
  creditsRevoked?: number;
  totalPaidUsd: number;
  totalTokenCostUsd: number;
  totalBilledUsd: number;
  licenseKey: string;
  status: "active" | "revoked";
  finalizedInvoice?: FinalizedInvoiceSummary;
  lastClockAdvancedAt?: string;
  createdAt: string;
}

export interface UsageLog {
  id: string;
  projectId: string;
  customerId: string;
  externalUserId: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  providerCostUsd: number;
  creditsDeducted: number;
  billedUsd: number;
  marginUsd: number;
  stripeMeterEventId?: string;
  latencyMs: number;
  status: "metered" | "blocked_402";
  createdAt: string;
}

export interface TokentillStore {
  users: User[];
  projects: Project[];
  customers: ProjectCustomer[];
  usageLogs: UsageLog[];
  processedSessions: string[];
  /** Idempotency-Key results for the metering API, keyed "<projectId>:<key>". */
  idempotency?: Record<string, { at: string; status: number; body?: unknown; pending?: boolean }>;
  /** Last successful exchange-rate snapshot (fallback if the feed is down). */
  fxRates?: FxRates;
  updatedAt: string;
}

/** The only project fields that may be sent to public pages (hosted checkout). */
export type PublicProject = Pick<
  Project,
  | "slug"
  | "name"
  | "description"
  | "domain"
  | "faviconUrl"
  | "websiteUrl"
  | "creditUnitName"
  | "geoPppDiscountPercent"
> & { packs: Omit<CreditPack, "stripePriceId">[] };

export function toPublicProject(p: Project): PublicProject {
  return {
    slug: p.slug,
    name: p.name,
    description: p.description,
    domain: p.domain,
    faviconUrl: p.faviconUrl,
    websiteUrl: p.websiteUrl,
    creditUnitName: p.creditUnitName,
    geoPppDiscountPercent: p.geoPppDiscountPercent,
    packs: p.packs.map(({ stripePriceId, ...pack }) => {
      void stripePriceId;
      return pack;
    }),
  };
}
