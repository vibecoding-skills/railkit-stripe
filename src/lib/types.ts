export type RegionCode = "US" | "EU" | "IN";

export interface EntitlementBlueprint {
  key: string;
  name: string;
  description: string;
}

export interface PricingBlueprint {
  productName: string;
  tagline: string;
  description: string;
  modelStack: string;
  avgCostPerCallUsd: number;
  unitLabel: string;
  baseMonthlyUsd: number;
  baseMonthlyEur: number;
  baseMonthlyGbp: number;
  baseMonthlyInr: number;
  includedCredits: number;
  starterPackUsd: number;
  starterPackEur: number;
  starterPackInr: number;
  topupPackUsd: number;
  topupCredits: number;
  meteredRateCentsPerCredit: string;
  geoPppDiscountPercent: number;
  targetGrossMarginPercent: number;
  entitlements: EntitlementBlueprint[];
  alertThresholdCredits: number;
  rationale: string;
  generatedBy: "gemini" | "openai" | "deterministic";
}

export interface ProvisionedStripeObjects {
  meterId: string;
  meterEventName: string;
  productId: string;
  topupProductId: string;
  basePriceId: string;
  meteredPriceId: string;
  starterPriceId: string;
  topupPriceId: string;
  entitlementFeatureIds: Array<{
    key: string;
    name: string;
    featureId: string;
  }>;
  couponId: string;
  promoCodeId: string;
  promoCode: string;
  alertId: string | null;
  alertStatus: "active" | "skipped";
  alertNote?: string;
}

export interface ProvisionedWorkspace {
  id: string;
  createdAt: string;
  blueprint: PricingBlueprint;
  stripe: ProvisionedStripeObjects;
  dashboardLinks: Record<string, string>;
}

export interface LicenseDevice {
  deviceId: string;
  label: string;
  activatedAt: string;
}

export interface LicenseKey {
  id: string;
  key: string;
  customerId: string;
  stripeCustomerId: string;
  status: "active" | "revoked";
  maxDevices: number;
  devices: LicenseDevice[];
  createdAt: string;
  revokedAt?: string;
  revokedReason?: string;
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

export interface CustomerRecord {
  id: string;
  stripeCustomerId: string;
  testClockId: string | null;
  subscriptionId: string | null;
  name: string;
  email: string;
  region: RegionCode;
  currency: "usd" | "eur" | "inr";
  country: string;
  addressSummary: string;
  creditsBalance: number;
  creditsGrantedTotal: number;
  creditsUsedTotal: number;
  creditGrantIds: string[];
  fulfilledSessionIds: string[];
  licenseKeyId: string | null;
  exportCompliant: boolean;
  exportChecklist: string[];
  createdAt: string;
  lastClockAdvancedAt?: string;
  finalizedInvoice?: FinalizedInvoiceSummary;
}

export interface UsageEventRecord {
  id: string;
  timestamp: string;
  customerId: string;
  stripeCustomerId: string;
  action:
    | "standard"
    | "burst"
    | "heavy_reasoning"
    | "checkout"
    | "topup"
    | "license"
    | "webhook"
    | "clock";
  creditsConsumed: number;
  revenueUsd: number;
  shadowCogsUsd: number;
  marginPercent: number;
  gatekeeperLatencyMs: number;
  status: "allowed" | "blocked_402" | "revoked" | "info";
  stripeMeterEventId?: string;
  stripeEventIdentifier?: string;
  summary: string;
}

export interface NexusEntry {
  jurisdiction: string;
  label: string;
  currency: "USD" | "EUR" | "INR";
  thresholdAmount: number;
  currentSalesAmount: number;
  transactionCount: number;
  status: "safe" | "approaching" | "threshold_reached" | "domestic";
  note: string;
}

export interface RailKitState {
  workspace: ProvisionedWorkspace | null;
  customers: CustomerRecord[];
  licenses: LicenseKey[];
  events: UsageEventRecord[];
  nexus: NexusEntry[];
  updatedAt: string;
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
