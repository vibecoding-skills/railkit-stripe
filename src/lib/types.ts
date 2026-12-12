export type RegionCode = "US" | "EU" | "IN";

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

export interface Project {
  id: string;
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
  projects: Project[];
  customers: ProjectCustomer[];
  usageLogs: UsageLog[];
  processedSessions: string[];
  updatedAt: string;
}
