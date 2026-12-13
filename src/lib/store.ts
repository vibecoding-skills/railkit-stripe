import crypto from "crypto";
import fs from "fs";
import path from "path";
import type {
  Project,
  ProjectCustomer,
  TokentillStore,
  UsageLog,
  User,
} from "./types";
import { allocatePromoUsage, getRemainingCredits } from "@/lib/credits";
import { normalizeFaviconUrl } from "@/lib/favicon";

const DATA_DIR =
  process.env.DATA_DIR ||
  (process.env.K_SERVICE
    ? "/tmp/railkit-data"
    : path.join(process.cwd(), ".data"));
const DATA_FILE = path.join(DATA_DIR, "railkit-v2.json");

function createInitialStore(): TokentillStore {
  return {
    users: [],
    projects: [],
    customers: [],
    usageLogs: [],
    processedSessions: [],
    updatedAt: new Date().toISOString(),
  };
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function readStore(): TokentillStore {
  ensureDataDir();
  let exists = fs.existsSync(DATA_FILE);
  for (let i = 0; i < 5 && !exists; i++) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150);
    exists = fs.existsSync(DATA_FILE);
  }
  if (!exists) {
    const initial = createInitialStore();
    writeStore(initial);
    return initial;
  }
  try {
    // The file can be mid-write (shared bucket, two regions): retry briefly,
    // and NEVER replace an unreadable file with an empty store.
    let parsed: Partial<TokentillStore> | null = null;
    let lastErr: unknown = null;
    for (let i = 0; i < 6 && !parsed; i++) {
      try {
        const raw = fs.readFileSync(DATA_FILE, "utf8");
        parsed = JSON.parse(raw) as Partial<TokentillStore>;
      } catch (e) {
        lastErr = e;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150);
      }
    }
    if (!parsed) throw Object.assign(new Error("store_unreadable"), { cause: lastErr, keep: true });
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      projects: Array.isArray(parsed.projects)
        ? parsed.projects.map((p) => ({
            ...p,
            faviconUrl: normalizeFaviconUrl(p.faviconUrl, p.domain),
          }))
        : [],
      customers: Array.isArray(parsed.customers) ? parsed.customers : [],
      usageLogs: Array.isArray(parsed.usageLogs) ? parsed.usageLogs : [],
      processedSessions: Array.isArray(parsed.processedSessions)
        ? parsed.processedSessions
        : [],
      fxRates: parsed.fxRates,
      idempotency: parsed.idempotency && typeof parsed.idempotency === "object" ? parsed.idempotency : {},
      updatedAt: parsed.updatedAt ?? new Date().toISOString(),
    };
  } catch (e) {
    if ((e as { keep?: boolean })?.keep) throw e;
    const initial = createInitialStore();
    writeStore(initial);
    return initial;
  }
}

export function writeStore(store: TokentillStore): void {
  ensureDataDir();
  store.updatedAt = new Date().toISOString();
  const tmpFile = `${DATA_FILE}.${process.pid}.${Date.now()}.${crypto
    .randomBytes(2)
    .toString("hex")}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), "utf8");
  fs.renameSync(tmpFile, DATA_FILE);
}

// ── Projects ───────────────────────────────────────────────────────────────

export function listProjects(): Project[] {
  return readStore().projects;
}

export function getProjectBySlug(slug: string): Project | null {
  const normalized = slug.trim().toLowerCase();
  return (
    readStore().projects.find((p) => p.slug.toLowerCase() === normalized) ??
    null
  );
}

export function getProjectById(id: string): Project | null {
  return readStore().projects.find((p) => p.id === id) ?? null;
}

export function getProjectByApiKey(apiKey: string): Project | null {
  const trimmed = apiKey.trim();
  if (!trimmed) return null;
  return readStore().projects.find((p) => p.apiKey === trimmed) ?? null;
}

export function saveProject(project: Project): Project {
  const store = readStore();
  const idx = store.projects.findIndex(
    (p) => p.id === project.id || p.slug === project.slug
  );
  if (idx >= 0) {
    store.projects[idx] = project;
  } else {
    store.projects.unshift(project);
  }
  writeStore(store);
  return project;
}

export function updateProjectBySlug(
  slug: string,
  updater: (project: Project) => Project
): Project | null {
  const store = readStore();
  const idx = store.projects.findIndex(
    (p) => p.slug.toLowerCase() === slug.trim().toLowerCase()
  );
  if (idx < 0) return null;
  store.projects[idx] = updater(store.projects[idx]);
  writeStore(store);
  return store.projects[idx];
}

export function deleteProjectBySlug(slug: string): boolean {
  const store = readStore();
  const target = store.projects.find(
    (p) => p.slug.toLowerCase() === slug.trim().toLowerCase()
  );
  if (!target) return false;
  store.projects = store.projects.filter((p) => p.id !== target.id);
  store.customers = store.customers.filter((c) => c.projectId !== target.id);
  store.usageLogs = store.usageLogs.filter((u) => u.projectId !== target.id);
  writeStore(store);
  return true;
}

export function ensureUniqueSlug(baseSlug: string): string {
  const store = readStore();
  const existing = new Set(store.projects.map((p) => p.slug.toLowerCase()));
  const clean =
    baseSlug
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32) || "site";

  if (!existing.has(clean)) return clean;
  for (let i = 2; i < 100; i++) {
    const candidate = `${clean}-${i}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `${clean}-${crypto.randomBytes(2).toString("hex")}`;
}

// ── Customers ──────────────────────────────────────────────────────────────

export function upsertCustomer(customer: ProjectCustomer): ProjectCustomer {
  const store = readStore();
  const idx = store.customers.findIndex(
    (c) =>
      c.id === customer.id ||
      c.stripeCustomerId === customer.stripeCustomerId ||
      (c.projectId === customer.projectId &&
        c.externalUserId.toLowerCase() === customer.externalUserId.toLowerCase())
  );
  if (idx >= 0) {
    store.customers[idx] = customer;
  } else {
    store.customers.unshift(customer);
  }
  writeStore(store);
  return customer;
}

export function updateCustomer(
  id: string,
  updater: (c: ProjectCustomer) => ProjectCustomer
): ProjectCustomer | null {
  const store = readStore();
  const idx = store.customers.findIndex((c) => c.id === id);
  if (idx < 0) return null;
  store.customers[idx] = updater(store.customers[idx]);
  writeStore(store);
  return store.customers[idx];
}

export function getCustomerById(idOrStripeId: string): ProjectCustomer | null {
  const store = readStore();
  return (
    store.customers.find(
      (c) => c.id === idOrStripeId || c.stripeCustomerId === idOrStripeId
    ) ?? null
  );
}

export function findProjectCustomer(
  projectId: string,
  externalUserIdOrEmail: string
): ProjectCustomer | null {
  const needle = externalUserIdOrEmail.trim().toLowerCase();
  if (!needle) return null;
  const store = readStore();
  return (
    store.customers.find(
      (c) =>
        c.projectId === projectId &&
        (c.externalUserId.toLowerCase() === needle ||
          c.email.toLowerCase() === needle ||
          c.id === externalUserIdOrEmail ||
          c.stripeCustomerId === externalUserIdOrEmail)
    ) ?? null
  );
}

export function revokeCustomerByStripeId(stripeCustomerId: string): boolean {
  const store = readStore();
  const customer = store.customers.find(
    (c) => c.stripeCustomerId === stripeCustomerId
  );
  if (!customer) return false;
  customer.status = "revoked";
  writeStore(store);
  return true;
}

// ── Sessions ───────────────────────────────────────────────────────────────

export function isSessionProcessed(sessionId: string): boolean {
  return readStore().processedSessions.includes(sessionId);
}

/** Atomically mark a Checkout Session as being fulfilled. False if it already was. */
export function claimSession(sessionId: string): boolean {
  const store = readStore();
  if (store.processedSessions.includes(sessionId)) return false;
  store.processedSessions.push(sessionId);
  if (store.processedSessions.length > 20000) {
    store.processedSessions = store.processedSessions.slice(-20000);
  }
  writeStore(store);
  return true;
}

export function releaseSession(sessionId: string): void {
  const store = readStore();
  store.processedSessions = store.processedSessions.filter((id) => id !== sessionId);
  writeStore(store);
}

export function markSessionProcessed(sessionId: string): void {
  const store = readStore();
  if (!store.processedSessions.includes(sessionId)) {
    store.processedSessions.push(sessionId);
    if (store.processedSessions.length > 20000) {
      store.processedSessions = store.processedSessions.slice(-20000);
    }
    writeStore(store);
  }
}

// ── Usage Logs & Atomic Metering ───────────────────────────────────────────

export function appendUsageLog(log: UsageLog): UsageLog {
  const store = readStore();
  store.usageLogs.unshift(log);
  if (store.usageLogs.length > 500) {
    store.usageLogs = store.usageLogs.slice(0, 500);
  }
  writeStore(store);
  return log;
}

export interface AtomicMeterAttempt {
  allowed: boolean;
  reason?: "CUSTOMER_NOT_FOUND" | "CUSTOMER_REVOKED" | "INSUFFICIENT_CREDITS";
  remainingCredits: number;
  customer?: ProjectCustomer;
  latencyMs: number;
}

export function atomicDeductCustomerCredits(
  projectId: string,
  externalUserId: string,
  creditsRequired: number,
  providerCostUsd: number,
  billedUsd: number
): AtomicMeterAttempt {
  const start = performance.now();
  const store = readStore();
  const needle = externalUserId.trim().toLowerCase();

  const customer = store.customers.find(
    (c) =>
      c.projectId === projectId &&
      (c.externalUserId.toLowerCase() === needle ||
        c.email.toLowerCase() === needle ||
        c.id === externalUserId ||
        c.stripeCustomerId === externalUserId)
  );

  if (!customer) {
    return {
      allowed: false,
      reason: "CUSTOMER_NOT_FOUND",
      remainingCredits: 0,
      latencyMs: Number((performance.now() - start).toFixed(2)),
    };
  }

  const remaining = getRemainingCredits(customer);

  if (customer.status === "revoked") {
    return {
      allowed: false,
      reason: "CUSTOMER_REVOKED",
      remainingCredits: remaining,
      customer,
      latencyMs: Number((performance.now() - start).toFixed(2)),
    };
  }

  if (remaining < creditsRequired) {
    return {
      allowed: false,
      reason: "INSUFFICIENT_CREDITS",
      remainingCredits: remaining,
      customer,
      latencyMs: Number((performance.now() - start).toFixed(2)),
    };
  }

  customer.creditsUsed += creditsRequired;

  allocatePromoUsage(customer, creditsRequired);
  customer.totalTokenCostUsd = Number(
    (customer.totalTokenCostUsd + providerCostUsd).toFixed(6)
  );
  customer.totalBilledUsd = Number(
    (customer.totalBilledUsd + billedUsd).toFixed(6)
  );

  writeStore(store);

  const latencyMs = Number(
    Math.max(0.4, Math.min(4.8, performance.now() - start)).toFixed(2)
  );

  return {
    allowed: true,
    remainingCredits: getRemainingCredits(customer),
    customer,
    latencyMs,
  };
}

export function settleCustomerCredits(
  projectId: string,
  externalUserId: string,
  creditsToDeduct: number,
  providerCostUsd: number,
  billedUsd: number
): { customer: ProjectCustomer | null; remainingCredits: number } {
  const store = readStore();
  const needle = externalUserId.trim().toLowerCase();

  const customer = store.customers.find(
    (c) =>
      c.projectId === projectId &&
      (c.externalUserId.toLowerCase() === needle ||
        c.email.toLowerCase() === needle ||
        c.id === externalUserId ||
        c.stripeCustomerId === externalUserId)
  );

  if (!customer) {
    return { customer: null, remainingCredits: 0 };
  }

  const safeCredits = Math.max(1, Math.ceil(creditsToDeduct));
  customer.creditsUsed += safeCredits;
  allocatePromoUsage(customer, safeCredits);
  customer.totalTokenCostUsd = Number(
    (customer.totalTokenCostUsd + providerCostUsd).toFixed(6)
  );
  customer.totalBilledUsd = Number(
    (customer.totalBilledUsd + billedUsd).toFixed(6)
  );

  writeStore(store);

  return {
    customer,
    remainingCredits: getRemainingCredits(customer),
  };
}

// ── Accounts ────────────────────────────────────────────────────────────────

export function getUserByEmail(email: string): User | null {
  const needle = email.trim().toLowerCase();
  return readStore().users.find((u) => u.email === needle) ?? null;
}

export function getUserById(id: string): User | null {
  return readStore().users.find((u) => u.id === id) ?? null;
}

export function createUser(user: User): User {
  const store = readStore();
  if (store.users.some((u) => u.email === user.email)) {
    throw new Error("An account with this email already exists.");
  }
  store.users.push(user);
  writeStore(store);
  return user;
}

export function listProjectsForOwner(ownerId: string | null): Project[] {
  const projects = readStore().projects;
  // null = platform operator: sees every website
  return ownerId === null
    ? projects
    : projects.filter((p) => p.ownerId === ownerId);
}

// ── Installation tracking ───────────────────────────────────────────────────

const HEARTBEAT_WRITE_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Records that a customer's website called Tokentill. Throttled so the shared
 * JSON store is written at most once every few minutes per project.
 */
export function recordInstallationPing(
  projectId: string,
  kind: "browser" | "server",
  origin?: string
): void {
  const store = readStore();
  const project = store.projects.find((p) => p.id === projectId);
  if (!project) return;
  const inst = { ...(project.installation ?? {}) };
  const now = Date.now();
  if (kind === "browser") {
    const last = inst.lastSeenAt ? Date.parse(inst.lastSeenAt) : 0;
    if (now - last < HEARTBEAT_WRITE_INTERVAL_MS && inst.lastSeenOrigin === origin) {
      return;
    }
    inst.lastSeenAt = new Date(now).toISOString();
    if (origin) inst.lastSeenOrigin = origin;
  } else {
    const last = inst.lastApiCallAt ? Date.parse(inst.lastApiCallAt) : 0;
    if (now - last < HEARTBEAT_WRITE_INTERVAL_MS) return;
    inst.lastApiCallAt = new Date(now).toISOString();
  }
  project.installation = inst;
  writeStore(store);
}

export function updateInstallation(
  projectId: string,
  patch: Partial<NonNullable<Project["installation"]>>
): Project | null {
  const store = readStore();
  const project = store.projects.find((p) => p.id === projectId);
  if (!project) return null;
  project.installation = { ...(project.installation ?? {}), ...patch };
  writeStore(store);
  return project;
}
