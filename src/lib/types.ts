export type RegionCode = "US" | "EU" | "IN";

/** Snapshot of USD exchange rates (units of each currency per 1 USD). */
export interface FxRates {
  base: "USD";
  rates: { EUR: number; GBP: number; INR: number };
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
  stripePriceId?: string;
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
  /** Last time RailKit found the embed snippet on the customer's homepage. */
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
  region: RegionCode;
  currency: "usd" | "eur" | "inr";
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

export interface RailKitStore {
  users: User[];
  projects: Project[];
  customers: ProjectCustomer[];
  usageLogs: UsageLog[];
  processedSessions: string[];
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
