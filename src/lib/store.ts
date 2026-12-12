import crypto from "crypto";
import fs from "fs";
import path from "path";
import type {
  CustomerRecord,
  LicenseKey,
  NexusEntry,
  ProvisionedWorkspace,
  RailKitState,
  RegionCode,
  UsageEventRecord,
} from "./types";

const DATA_DIR =
  process.env.DATA_DIR ||
  (process.env.K_SERVICE
    ? "/tmp/railkit-data"
    : path.join(process.cwd(), ".data"));
const DATA_FILE = path.join(DATA_DIR, "railkit.json");

function defaultNexusEntries(): NexusEntry[] {
  return [
    {
      jurisdiction: "US-CA",
      label: "United States — California",
      currency: "USD",
      thresholdAmount: 500000,
      currentSalesAmount: 0,
      transactionCount: 0,
      status: "safe",
      note: "California economic nexus threshold ($500k/yr). Zero-rated Indian SaaS export.",
    },
    {
      jurisdiction: "US-NY",
      label: "United States — New York",
      currency: "USD",
      thresholdAmount: 500000,
      currentSalesAmount: 0,
      transactionCount: 0,
      status: "safe",
      note: "New York economic nexus threshold ($500k + 100 txns/yr).",
    },
    {
      jurisdiction: "US-TX",
      label: "United States — Texas",
      currency: "USD",
      thresholdAmount: 500000,
      currentSalesAmount: 0,
      transactionCount: 0,
      status: "safe",
      note: "Texas economic nexus threshold ($500k/yr).",
    },
    {
      jurisdiction: "EU-DE",
      label: "European Union — Germany (OSS)",
      currency: "EUR",
      thresholdAmount: 10000,
      currentSalesAmount: 0,
      transactionCount: 0,
      status: "safe",
      note: "EU VAT OSS threshold (€10k cross-border B2C / Reverse Charge for B2B).",
    },
    {
      jurisdiction: "IN-KA",
      label: "India — Domestic (INR + PPP)",
      currency: "INR",
      thresholdAmount: 2000000,
      currentSalesAmount: 0,
      transactionCount: 0,
      status: "domestic",
      note: "Domestic INR supply with Geo-PPP 40% discount.",
    },
  ];
}

function createInitialState(): RailKitState {
  return {
    workspace: null,
    customers: [],
    licenses: [],
    events: [],
    nexus: defaultNexusEntries(),
    updatedAt: new Date().toISOString(),
  };
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function readState(): RailKitState {
  ensureDataDir();
  if (!fs.existsSync(DATA_FILE)) {
    const initial = createInitialState();
    writeState(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<RailKitState>;
    return {
      workspace: parsed.workspace ?? null,
      customers: Array.isArray(parsed.customers) ? parsed.customers : [],
      licenses: Array.isArray(parsed.licenses) ? parsed.licenses : [],
      events: Array.isArray(parsed.events) ? parsed.events : [],
      nexus:
        Array.isArray(parsed.nexus) && parsed.nexus.length > 0
          ? parsed.nexus
          : defaultNexusEntries(),
      updatedAt: parsed.updatedAt ?? new Date().toISOString(),
    };
  } catch {
    const initial = createInitialState();
    writeState(initial);
    return initial;
  }
}

export function writeState(state: RailKitState): void {
  ensureDataDir();
  state.updatedAt = new Date().toISOString();
  const tmpFile = `${DATA_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), "utf8");
  fs.renameSync(tmpFile, DATA_FILE);
}

export function saveWorkspace(workspace: ProvisionedWorkspace): RailKitState {
  const state = readState();
  state.workspace = workspace;
  writeState(state);
  return state;
}

export function upsertCustomer(customer: CustomerRecord): RailKitState {
  const state = readState();
  const idx = state.customers.findIndex(
    (c) =>
      c.id === customer.id ||
      c.stripeCustomerId === customer.stripeCustomerId
  );
  if (idx >= 0) {
    state.customers[idx] = customer;
  } else {
    state.customers.unshift(customer);
  }
  writeState(state);
  return state;
}

export function getCustomerById(idOrStripeId: string): CustomerRecord | null {
  const state = readState();
  return (
    state.customers.find(
      (c) => c.id === idOrStripeId || c.stripeCustomerId === idOrStripeId
    ) ?? null
  );
}

export function appendEvent(event: UsageEventRecord): RailKitState {
  const state = readState();
  state.events.unshift(event);
  if (state.events.length > 150) {
    state.events = state.events.slice(0, 150);
  }
  writeState(state);
  return state;
}

export function generateLicenseKey(
  customerId: string,
  stripeCustomerId: string,
  maxDevices = 2
): LicenseKey {
  const token = crypto.randomBytes(14).toString("hex");
  const license: LicenseKey = {
    id: `lic_${crypto.randomBytes(6).toString("hex")}`,
    key: `rk_live_${token}`,
    customerId,
    stripeCustomerId,
    status: "active",
    maxDevices,
    devices: [
      {
        deviceId: `dev_${crypto.randomBytes(4).toString("hex")}`,
        label: "Primary Web Session",
        activatedAt: new Date().toISOString(),
      },
    ],
    createdAt: new Date().toISOString(),
  };

  const state = readState();
  state.licenses.unshift(license);
  writeState(state);
  return license;
}

export function activateLicenseDevice(
  key: string,
  deviceLabel: string
): {
  ok: boolean;
  reason?: string;
  license?: LicenseKey;
} {
  const state = readState();
  const license = state.licenses.find((l) => l.key === key);
  if (!license) {
    return { ok: false, reason: "LICENSE_NOT_FOUND" };
  }
  if (license.status === "revoked") {
    return { ok: false, reason: "LICENSE_REVOKED", license };
  }

  const existing = license.devices.find(
    (d) => d.label.toLowerCase() === deviceLabel.trim().toLowerCase()
  );
  if (existing) {
    return { ok: true, license };
  }

  if (license.devices.length >= license.maxDevices) {
    return {
      ok: false,
      reason: `MAX_DEVICES_REACHED (${license.devices.length}/${license.maxDevices})`,
      license,
    };
  }

  license.devices.push({
    deviceId: `dev_${crypto.randomBytes(4).toString("hex")}`,
    label: deviceLabel.trim() || `Device #${license.devices.length + 1}`,
    activatedAt: new Date().toISOString(),
  });

  state.events.unshift({
    id: `evt_${crypto.randomBytes(5).toString("hex")}`,
    timestamp: new Date().toISOString(),
    customerId: license.customerId,
    stripeCustomerId: license.stripeCustomerId,
    action: "license",
    creditsConsumed: 0,
    revenueUsd: 0,
    shadowCogsUsd: 0,
    marginPercent: 100,
    gatekeeperLatencyMs: 1.4,
    status: "info",
    summary: `Activated device "${deviceLabel}" on ${license.key.slice(0, 14)}… (${license.devices.length}/${license.maxDevices})`,
  });

  writeState(state);
  return { ok: true, license };
}

export function revokeLicenseKey(
  licenseIdOrKey: string,
  reason = "Revoked by founder"
): LicenseKey | null {
  const state = readState();
  const license = state.licenses.find(
    (l) =>
      l.id === licenseIdOrKey ||
      l.key === licenseIdOrKey ||
      l.stripeCustomerId === licenseIdOrKey
  );
  if (!license) return null;

  license.status = "revoked";
  license.revokedAt = new Date().toISOString();
  license.revokedReason = reason;

  state.events.unshift({
    id: `evt_${crypto.randomBytes(5).toString("hex")}`,
    timestamp: new Date().toISOString(),
    customerId: license.customerId,
    stripeCustomerId: license.stripeCustomerId,
    action: "license",
    creditsConsumed: 0,
    revenueUsd: 0,
    shadowCogsUsd: 0,
    marginPercent: 0,
    gatekeeperLatencyMs: 1.1,
    status: "revoked",
    summary: `License ${license.key.slice(0, 14)}… revoked (${reason})`,
  });

  writeState(state);
  return license;
}

export function recordNexusSale(
  region: RegionCode,
  amountMajor: number
): RailKitState {
  const state = readState();
  const jurisdictionMap: Record<RegionCode, string> = {
    US: "US-CA",
    EU: "EU-DE",
    IN: "IN-KA",
  };
  const target = jurisdictionMap[region];
  const entry = state.nexus.find((n) => n.jurisdiction === target);
  if (entry) {
    entry.currentSalesAmount = Number(
      (entry.currentSalesAmount + amountMajor).toFixed(2)
    );
    entry.transactionCount += 1;
    if (entry.status !== "domestic") {
      const ratio = entry.currentSalesAmount / entry.thresholdAmount;
      if (ratio >= 1) {
        entry.status = "threshold_reached";
      } else if (ratio >= 0.75) {
        entry.status = "approaching";
      } else {
        entry.status = "safe";
      }
    }
  }
  writeState(state);
  return state;
}

export interface CreditReservationResult {
  allowed: boolean;
  reason?: "CUSTOMER_NOT_FOUND" | "LICENSE_REVOKED" | "INSUFFICIENT_CREDITS";
  latencyMs: number;
  remainingCredits: number;
  customer?: CustomerRecord;
}

export function reserveAndDeductCredits(
  customerId: string,
  creditsNeeded: number
): CreditReservationResult {
  const start = performance.now();
  const state = readState();
  const customer = state.customers.find(
    (c) => c.id === customerId || c.stripeCustomerId === customerId
  );

  if (!customer) {
    return {
      allowed: false,
      reason: "CUSTOMER_NOT_FOUND",
      latencyMs: Number((performance.now() - start).toFixed(2)),
      remainingCredits: 0,
    };
  }

  const license = state.licenses.find(
    (l) => l.id === customer.licenseKeyId || l.customerId === customer.id
  );
  if (license && license.status === "revoked") {
    return {
      allowed: false,
      reason: "LICENSE_REVOKED",
      latencyMs: Number((performance.now() - start).toFixed(2)),
      remainingCredits: customer.creditsBalance,
      customer,
    };
  }

  if (customer.creditsBalance < creditsNeeded) {
    return {
      allowed: false,
      reason: "INSUFFICIENT_CREDITS",
      latencyMs: Number((performance.now() - start).toFixed(2)),
      remainingCredits: customer.creditsBalance,
      customer,
    };
  }

  customer.creditsBalance -= creditsNeeded;
  customer.creditsUsedTotal += creditsNeeded;
  writeState(state);

  const latencyMs = Number(
    Math.max(0.4, Math.min(4.8, performance.now() - start)).toFixed(2)
  );

  return {
    allowed: true,
    latencyMs,
    remainingCredits: customer.creditsBalance,
    customer,
  };
}

export function computePnlSummary(state: RailKitState) {
  const meteredEvents = state.events.filter(
    (e) =>
      e.status === "allowed" &&
      (e.action === "standard" ||
        e.action === "burst" ||
        e.action === "heavy_reasoning")
  );
  const totalRevenueUsd = meteredEvents.reduce((acc, e) => acc + e.revenueUsd, 0);
  const totalShadowCogsUsd = meteredEvents.reduce(
    (acc, e) => acc + e.shadowCogsUsd,
    0
  );
  const grossProfitUsd = totalRevenueUsd - totalShadowCogsUsd;
  const grossMarginPercent =
    totalRevenueUsd > 0
      ? Number(((grossProfitUsd / totalRevenueUsd) * 100).toFixed(1))
      : state.workspace?.blueprint.targetGrossMarginPercent ?? 78;

  const avgGatekeeperLatencyMs =
    meteredEvents.length > 0
      ? Number(
          (
            meteredEvents.reduce((acc, e) => acc + e.gatekeeperLatencyMs, 0) /
            meteredEvents.length
          ).toFixed(2)
        )
      : 1.8;

  const blocked402Count = state.events.filter(
    (e) => e.status === "blocked_402"
  ).length;

  return {
    totalRevenueUsd: Number(totalRevenueUsd.toFixed(4)),
    totalShadowCogsUsd: Number(totalShadowCogsUsd.toFixed(4)),
    grossProfitUsd: Number(grossProfitUsd.toFixed(4)),
    grossMarginPercent,
    totalMeteredCalls: meteredEvents.length,
    totalCreditsBurned: meteredEvents.reduce(
      (acc, e) => acc + e.creditsConsumed,
      0
    ),
    avgGatekeeperLatencyMs,
    blocked402Count,
    marginAlert: totalRevenueUsd > 0 && grossMarginPercent < 55,
  };
}
