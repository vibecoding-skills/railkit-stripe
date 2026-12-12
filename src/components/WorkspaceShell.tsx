"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Calculator,
  Check,
  Code2,
  Copy,
  CreditCard,
  ExternalLink,
  FastForward,
  Globe,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Unlock,
  Users,
  X,
  Zap,
} from "lucide-react";
import { AI_MODELS, computeModelRateCard, valueTokens } from "@/lib/models";
import type {
  Project,
  ProjectCustomer,
  StripeAccountStatus,
  UsageLog,
} from "@/lib/types";
import OnboardModal from "./OnboardModal";

type NavTab =
  | "overview"
  | "gateway"
  | "valuation"
  | "customers"
  | "embed"
  | "billing";

interface GatewayResponseState {
  status: number;
  ok: boolean;
  responseText?: string;
  modelUsed?: string;
  usage?: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
  billing?: {
    providerCostUsd: number;
    billedUsd: number;
    marginUsd: number;
    marginPercent?: number;
    creditsDeducted: number;
    remainingCredits: number;
    stripeMeterEventId: string | null;
    stripeNote?: string;
    latencyMs: number;
  };
  rawGeminiUsage?: Record<string, unknown> | null;
  headers: Record<string, string>;
  blocked?: boolean;
  error?: string;
  message?: string;
  remainingCredits?: number;
  latencyMs?: number;
  topupUrl?: string;
  rawBody: Record<string, unknown>;
}

interface WorkspacePayload {
  stripeStatus: StripeAccountStatus;
  projects: Project[];
  customers: ProjectCustomer[];
  usageLogs: UsageLog[];
  isAdmin?: boolean;
  adminProtected?: boolean;
}

interface BillingPreviewData {
  invoicePreview: {
    currency: string;
    subtotal: number;
    total: number;
    amountDue: number;
    lines: Array<{
      description: string | null;
      amount: number;
      quantity: number | null;
    }>;
  } | null;
  creditBalance: {
    availableAmount: number;
    ledgerAmount: number;
    currency: string;
  } | null;
  previewNote?: string;
}

export default function WorkspaceShell() {
  const [data, setData] = useState<WorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>("overview");
  const [onboardOpen, setOnboardOpen] = useState(false);
  const [appOrigin, setAppOrigin] = useState("http://localhost:3000");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Token Valuation tab state
  const [draftMargin, setDraftMargin] = useState(75);
  const [draftModels, setDraftModels] = useState<string[]>([]);
  const [savingValuation, setSavingValuation] = useState(false);
  const [valuationSaved, setValuationSaved] = useState(false);
  const [calcModelId, setCalcModelId] = useState("gemini-3.1-flash-lite");
  const [calcInputTokens, setCalcInputTokens] = useState(25000);
  const [calcOutputTokens, setCalcOutputTokens] = useState(4000);

  // Customers & Metering Tester state
  const [meterUserId, setMeterUserId] = useState("");
  const [meterModelId, setMeterModelId] = useState("gemini-3.1-flash-lite");
  const [meterInTokens, setMeterInTokens] = useState(40000);
  const [meterOutTokens, setMeterOutTokens] = useState(8000);
  const [meteringBusy, setMeteringBusy] = useState(false);
  const [meterResponse, setMeterResponse] = useState<{
    status: number;
    body: Record<string, unknown>;
  } | null>(null);

  // Embed live widget test toggle
  const [widgetMounted, setWidgetMounted] = useState(false);

  // Billing tab state
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<BillingPreviewData | null>(
    null
  );
  const [clockBusy, setClockBusy] = useState(false);
  const [portalBusy, setPortalBusy] = useState(false);
  const [billingMessage, setBillingMessage] = useState<string | null>(null);

  // Live AI Gateway Console state
  const [gwUserId, setGwUserId] = useState("demo_user_1");
  const [gwPrompt, setGwPrompt] = useState(
    "In 2 concise sentences, explain why AI startups need real-time token metering and prepaid credit gates."
  );
  const [gwBusy, setGwBusy] = useState(false);
  const [gwGrantBusy, setGwGrantBusy] = useState<"grant" | "drain" | null>(null);
  const [gwNotice, setGwNotice] = useState<string | null>(null);
  const [gwResponse, setGwResponse] = useState<GatewayResponseState | null>(null);

  // Admin session unlock modal state
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminTokenInput, setAdminTokenInput] = useState("");
  const [adminAuthBusy, setAdminAuthBusy] = useState(false);
  const [adminAuthError, setAdminAuthError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setAppOrigin(window.location.origin);
    }
  }, []);

  const loadWorkspace = useCallback(async (preferredSlug?: string) => {
    try {
      const res = await fetch("/api/projects", { cache: "no-store" });
      if (!res.ok) return;
      const payload = (await res.json()) as WorkspacePayload;
      setData(payload);
      setSelectedSlug((prev) => {
        if (preferredSlug) return preferredSlug;
        if (prev && payload.projects.some((p) => p.slug === prev)) return prev;
        return payload.projects[0]?.slug ?? null;
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        const queryToken = url.searchParams.get("admin")?.trim();
        if (queryToken) {
          url.searchParams.delete("admin");
          const cleanUrl = `${url.pathname}${url.search}${url.hash}`;
          window.history.replaceState({}, "", cleanUrl);
          try {
            await fetch("/api/admin/auth", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ token: queryToken }),
            });
          } catch {
            // Ignore and fall through to workspace load
          }
        }
      }
      if (!cancelled) {
        await loadWorkspace();
      }
    }
    bootstrap();
    return () => {
      cancelled = true;
    };
  }, [loadWorkspace]);

  async function handleAdminUnlock(e: React.FormEvent) {
    e.preventDefault();
    const token = adminTokenInput.trim();
    if (!token) return;
    setAdminAuthBusy(true);
    setAdminAuthError(null);
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const payload = (await res.json()) as { error?: string };
      if (!res.ok) {
        setAdminAuthError(payload.error || "Invalid admin token.");
        return;
      }
      setAdminTokenInput("");
      setAdminModalOpen(false);
      await loadWorkspace(activeProject?.slug);
    } catch {
      setAdminAuthError("Failed to verify admin token.");
    } finally {
      setAdminAuthBusy(false);
    }
  }

  async function handleAdminSignOut() {
    setAdminAuthBusy(true);
    try {
      await fetch("/api/admin/auth", { method: "DELETE" });
      await loadWorkspace(activeProject?.slug);
    } finally {
      setAdminAuthBusy(false);
    }
  }

  const activeProject = useMemo(
    () =>
      data?.projects.find((p) => p.slug === selectedSlug) ??
      data?.projects[0] ??
      null,
    [data, selectedSlug]
  );

  const projectCustomers = useMemo(
    () =>
      activeProject
        ? (data?.customers ?? []).filter(
            (c) => c.projectId === activeProject.id
          )
        : [],
    [data, activeProject]
  );

  const projectLogs = useMemo(
    () =>
      activeProject
        ? (data?.usageLogs ?? []).filter(
            (u) => u.projectId === activeProject.id
          )
        : [],
    [data, activeProject]
  );

  // Sync local editor state when activeProject changes
  useEffect(() => {
    if (!activeProject) return;
    setDraftMargin(activeProject.targetMarginPercent);
    setDraftModels(activeProject.selectedModelIds);
    setCalcModelId(activeProject.selectedModelIds[0] || "gemini-3.1-flash-lite");
    setMeterModelId(
      activeProject.selectedModelIds[0] || "gemini-3.1-flash-lite"
    );
    setMeterResponse(null);
    setGwResponse(null);
    setGwNotice(null);
    setPreviewData(null);
    setBillingMessage(null);
  }, [activeProject]);

  useEffect(() => {
    if (projectCustomers.length > 0) {
      setMeterUserId((prev) =>
        projectCustomers.some((c) => c.externalUserId === prev)
          ? prev
          : projectCustomers[0].externalUserId
      );
      setGwUserId((prev) =>
        projectCustomers.some((c) => c.externalUserId === prev)
          ? prev
          : projectCustomers[0].externalUserId
      );
      setSelectedCustomerId((prev) =>
        projectCustomers.some((c) => c.id === prev)
          ? prev
          : projectCustomers[0].id
      );
    } else {
      setMeterUserId("user_123");
      setGwUserId("demo_user_1");
      setSelectedCustomerId("");
    }
  }, [projectCustomers]);

  // Mount / unmount real embed.js widget on screen
  useEffect(() => {
    const existingScript = document.getElementById("rk-live-test-script");
    const existingRoot = document.getElementById("railkit-embed-root");
    if (existingScript) existingScript.remove();
    if (existingRoot) existingRoot.remove();

    if (widgetMounted && activeProject) {
      const s = document.createElement("script");
      s.id = "rk-live-test-script";
      s.src = `/api/embed.js?t=${Date.now()}`;
      s.setAttribute("data-project", activeProject.slug);
      s.setAttribute("data-user", meterUserId || "user_123");
      document.body.appendChild(s);
    }

    return () => {
      const sc = document.getElementById("rk-live-test-script");
      const rt = document.getElementById("railkit-embed-root");
      if (sc) sc.remove();
      if (rt) rt.remove();
    };
  }, [widgetMounted, activeProject, meterUserId]);

  const kpis = useMemo(() => {
    const meteredLogs = projectLogs.filter((l) => l.status === "metered");
    const meteredRevenue = meteredLogs.reduce((a, l) => a + l.billedUsd, 0);
    const paidRevenue = projectCustomers.reduce((a, c) => a + c.totalPaidUsd, 0);
    const totalCogs = meteredLogs.reduce((a, l) => a + l.providerCostUsd, 0);
    const grossMarginPct =
      meteredRevenue > 0
        ? ((meteredRevenue - totalCogs) / meteredRevenue) * 100
        : activeProject?.targetMarginPercent ?? 75;
    const totalRemainingCredits = projectCustomers.reduce(
      (a, c) => a + Math.max(0, c.creditsGranted - c.creditsUsed),
      0
    );
    const blockedCount = projectLogs.filter(
      (l) => l.status === "blocked_402"
    ).length;

    return {
      meteredRevenue,
      paidRevenue,
      totalCogs,
      grossMarginPct,
      totalRemainingCredits,
      blockedCount,
      meteredCalls: meteredLogs.length,
    };
  }, [projectLogs, projectCustomers, activeProject]);

  const calcResult = useMemo(
    () =>
      valueTokens({
        modelId: calcModelId,
        inputTokens: calcInputTokens,
        outputTokens: calcOutputTokens,
        targetMarginPercent: draftMargin,
        creditPriceUsd: activeProject?.creditPriceUsd ?? 0.001,
      }),
    [
      calcModelId,
      calcInputTokens,
      calcOutputTokens,
      draftMargin,
      activeProject?.creditPriceUsd,
    ]
  );

  function copyText(id: string, value: string) {
    navigator.clipboard.writeText(value);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  }

  // Debounced auto-save when Target Gross Margin slider changes
  useEffect(() => {
    if (!activeProject) return;
    if (draftMargin === activeProject.targetMarginPercent) return;
    setValuationSaved(false);
    const timer = setTimeout(async () => {
      setSavingValuation(true);
      try {
        const res = await fetch(
          `/api/projects/${encodeURIComponent(activeProject.slug)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              targetMarginPercent: draftMargin,
            }),
          }
        );
        if (res.ok) {
          const payload = (await res.json()) as { project?: Project };
          if (payload.project) {
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    projects: prev.projects.map((p) =>
                      p.slug === payload.project!.slug ? payload.project! : p
                    ),
                  }
                : prev
            );
          }
          setValuationSaved(true);
        }
      } finally {
        setSavingValuation(false);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [draftMargin, activeProject]);

  async function handleSaveValuation() {
    if (!activeProject) return;
    setSavingValuation(true);
    setValuationSaved(false);
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(activeProject.slug)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetMarginPercent: draftMargin,
            selectedModelIds: draftModels,
          }),
        }
      );
      if (res.ok) {
        await loadWorkspace(activeProject.slug);
        setValuationSaved(true);
      }
    } finally {
      setSavingValuation(false);
    }
  }

  async function handleDeleteProject(slug: string) {
    const res = await fetch(`/api/projects/${encodeURIComponent(slug)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setWidgetMounted(false);
      await loadWorkspace();
    }
  }

  async function handleTestMeter(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProject) return;
    setMeteringBusy(true);
    setMeterResponse(null);
    try {
      const res = await fetch("/api/v1/meter", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": activeProject.apiKey,
        },
        body: JSON.stringify({
          userId: meterUserId.trim() || "user_123",
          modelId: meterModelId,
          inputTokens: meterInTokens,
          outputTokens: meterOutTokens,
        }),
      });
      const body = (await res.json()) as Record<string, unknown>;
      setMeterResponse({ status: res.status, body });
      await loadWorkspace(activeProject.slug);
    } finally {
      setMeteringBusy(false);
    }
  }

  async function handleLoadInvoicePreview(customerId: string) {
    if (!customerId) return;
    setPreviewLoading(true);
    setBillingMessage(null);
    try {
      const res = await fetch(
        `/api/billing/preview?customerId=${encodeURIComponent(customerId)}`
      );
      const payload = await res.json();
      if (res.ok) {
        setPreviewData(payload as BillingPreviewData);
      } else {
        setBillingMessage(payload.error || "Could not load invoice preview.");
      }
    } finally {
      setPreviewLoading(false);
    }
  }

  async function handleAdvanceClock(customerId: string) {
    if (!customerId) return;
    setClockBusy(true);
    setBillingMessage(
      "Advancing Stripe Test Clock by 30 days & finalizing invoice (~15–25s)..."
    );
    try {
      const res = await fetch("/api/billing/advance-clock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerId, days: 30 }),
      });
      const payload = await res.json();
      if (res.ok) {
        setBillingMessage(
          payload.invoice
            ? `Test Clock advanced +30 days (${payload.clockStatus}) — Invoice ${
                payload.invoice.number || payload.invoice.id
              } (${payload.invoice.currency} ${payload.invoice.total.toFixed(2)} · ${
                payload.invoice.status || "finalized"
              })`
            : payload.clockStatus === "advancing"
              ? "Stripe Test Clock is still advancing (+30 days). Wait a few seconds and click Upcoming Invoice Preview or Refresh to view the finalized invoice."
              : `Test Clock advanced +30 days (${payload.clockStatus}). No new invoice was finalized yet for this customer.`
        );
        await loadWorkspace(activeProject?.slug);
      } else {
        setBillingMessage(payload.error || "Failed to advance Test Clock.");
      }
    } catch {
      setBillingMessage(
        "Network timeout while advancing Stripe Test Clock. Click Refresh to check if the invoice finalized."
      );
    } finally {
      setClockBusy(false);
    }
  }

  async function handleOpenPortal(customerId: string) {
    if (!customerId) return;
    setPortalBusy(true);
    setBillingMessage(null);
    try {
      const res = await fetch("/api/billing/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerId, returnPath: "/" }),
      });
      const payload = await res.json();
      if (res.ok && payload.url) {
        window.open(payload.url, "_blank", "noopener,noreferrer");
      } else {
        setBillingMessage(payload.error || "Failed to open Customer Portal.");
      }
    } finally {
      setPortalBusy(false);
    }
  }

  async function handleGatewayDemoGrant(action: "grant" | "drain") {
    if (!activeProject) return;
    const targetUser = gwUserId.trim() || "demo_user_1";
    setGwGrantBusy(action);
    setGwNotice(null);
    try {
      const res = await fetch("/api/customers/demo-grant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectSlug: activeProject.slug,
          externalUserId: targetUser,
          action,
          credits: 50,
        }),
      });
      const payload = (await res.json()) as Record<string, unknown>;
      if (res.ok) {
        if (action === "grant") {
          setGwUserId(targetUser);
          setGwNotice(
            `Granted +50 ${activeProject.creditUnitName} to ${targetUser} (remaining: ${Number(
              payload.remainingCredits ?? 50
            ).toLocaleString()}). Backed by Stripe Sandbox.`
          );
        } else {
          setGwNotice(
            `Drained ${targetUser} to 0 ${activeProject.creditUnitName}. Send a prompt now to trigger a live HTTP 402 block!`
          );
        }
        await loadWorkspace(activeProject.slug);
      } else {
        setGwNotice(
          typeof payload.error === "string"
            ? payload.error
            : "Failed to update demo user balance."
        );
      }
    } finally {
      setGwGrantBusy(null);
    }
  }

  async function handleSendGatewayPrompt(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProject) return;
    setGwBusy(true);
    setGwResponse(null);
    setGwNotice(null);
    try {
      const targetUser = gwUserId.trim() || "demo_user_1";
      const res = await fetch("/api/gateway/gemini", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-railkit-key": activeProject.apiKey,
          "x-railkit-user": targetUser,
        },
        body: JSON.stringify({
          userId: targetUser,
          prompt: gwPrompt,
        }),
      });

      const rawBody = (await res.json()) as Record<string, unknown>;
      const collectedHeaders: Record<string, string> = {};
      res.headers.forEach((value, key) => {
        if (key.toLowerCase().startsWith("x-railkit-")) {
          collectedHeaders[key] = value;
        }
      });

      const bodyHeaders =
        rawBody.headers && typeof rawBody.headers === "object"
          ? (rawBody.headers as Record<string, string>)
          : {};

      setGwResponse({
        status: res.status,
        ok: res.ok,
        responseText:
          typeof rawBody.responseText === "string"
            ? rawBody.responseText
            : undefined,
        modelUsed:
          typeof rawBody.modelUsed === "string" ? rawBody.modelUsed : undefined,
        usage:
          rawBody.usage && typeof rawBody.usage === "object"
            ? (rawBody.usage as GatewayResponseState["usage"])
            : undefined,
        billing:
          rawBody.billing && typeof rawBody.billing === "object"
            ? (rawBody.billing as GatewayResponseState["billing"])
            : undefined,
        rawGeminiUsage:
          rawBody.rawGeminiUsage && typeof rawBody.rawGeminiUsage === "object"
            ? (rawBody.rawGeminiUsage as Record<string, unknown>)
            : null,
        headers:
          Object.keys(bodyHeaders).length > 0 ? bodyHeaders : collectedHeaders,
        blocked: Boolean(rawBody.blocked),
        error: typeof rawBody.error === "string" ? rawBody.error : undefined,
        message:
          typeof rawBody.message === "string" ? rawBody.message : undefined,
        remainingCredits:
          typeof rawBody.remainingCredits === "number"
            ? rawBody.remainingCredits
            : undefined,
        latencyMs:
          typeof rawBody.latencyMs === "number" ? rawBody.latencyMs : undefined,
        topupUrl:
          typeof rawBody.topupUrl === "string" ? rawBody.topupUrl : undefined,
        rawBody,
      });

      await loadWorkspace(activeProject.slug);
    } catch (err) {
      setGwNotice(
        err instanceof Error ? err.message : "Gateway request failed."
      );
    } finally {
      setGwBusy(false);
    }
  }

  const stripeStatus = data?.stripeStatus;
  const isAdmin = data?.isAdmin ?? true;
  const adminProtected = data?.adminProtected ?? false;
  const displayApiKey = activeProject
    ? isAdmin && activeProject.apiKey
      ? activeProject.apiKey
      : activeProject.apiKeyMasked || "rk_proj_••••"
    : "";

  const hostedUrl = activeProject
    ? `${appOrigin}/p/${activeProject.slug}`
    : "";
  const embedSnippet = activeProject
    ? `<script src="${appOrigin}/api/embed.js" data-project="${activeProject.slug}" data-user="user_123"></script>`
    : "";

  const curlMeterSnippet = activeProject
    ? `curl -X POST "${appOrigin}/api/v1/meter" \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: ${displayApiKey}" \\
  -d '{
    "userId": "${meterUserId || "user_123"}",
    "modelId": "${activeProject.selectedModelIds[0] || "gemini-3.1-flash-lite"}",
    "inputTokens": 25000,
    "outputTokens": 4000
  }'`
    : "";

  const tsMeterSnippet = activeProject
    ? `const res = await fetch("${appOrigin}/api/v1/meter", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "x-api-key": process.env.RAILKIT_API_KEY!, // ${displayApiKey}
  },
  body: JSON.stringify({
    userId: currentUser.id,
    modelId: "${activeProject.selectedModelIds[0] || "gemini-3.1-flash-lite"}",
    inputTokens: usage.promptTokens,
    outputTokens: usage.completionTokens,
  }),
});

if (res.status === 402) {
  const { topupUrl } = await res.json();
  return redirect(topupUrl); // Prompt user to buy more ${activeProject.creditUnitName}
}`
    : "";

  const openaiGatewaySnippet = activeProject
    ? `import OpenAI from "openai";

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY, // Your own OpenAI key (BYOK)
  baseURL: "${appOrigin}/api/gateway/openai", // 1-line RailKit Proxy!
  defaultHeaders: {
    "x-railkit-key": "${displayApiKey}",
    "x-railkit-user": currentUser.id, // e.g. "${gwUserId || "demo_user_1"}"
  },
});

// RailKit checks balance in <5ms (402 if 0), intercepts real tokens & meters to Stripe!
const completion = await openai.chat.completions.create({
  model: "gpt-4o-mini",
  messages: [{ role: "user", content: "Summarize this document" }],
});`
    : "";

  const geminiGatewaySnippet = activeProject
    ? `const res = await fetch("${appOrigin}/api/gateway/gemini", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "x-railkit-key": "${displayApiKey}",
    "x-railkit-user": currentUser.id, // e.g. "${gwUserId || "demo_user_1"}"
    "x-gemini-api-key": process.env.GEMINI_API_KEY!, // BYOK
  },
  body: JSON.stringify({
    prompt: "Explain real-time token billing in 2 sentences.",
  }),
});

if (res.status === 402) {
  const { topupUrl } = await res.json();
  window.location.href = topupUrl; // Instant Stripe Checkout Top-Up
}`
    : "";

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    liveDot?: boolean;
  }> = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "gateway", label: "Live AI Gateway", icon: Radio, liveDot: true },
    { id: "valuation", label: "Token Valuation", icon: Calculator },
    { id: "customers", label: "Customers & Metering", icon: Users },
    { id: "embed", label: "Embed & API", icon: Code2 },
    { id: "billing", label: "Stripe Billing", icon: CreditCard },
  ];

  const selectedCustomer =
    projectCustomers.find((c) => c.id === selectedCustomerId) ??
    projectCustomers[0] ??
    null;

  return (
    <div className="flex min-h-screen bg-[#07090f] text-slate-100">
      {/* Left Sidebar */}
      <aside className="flex w-64 shrink-0 flex-col border-r border-slate-800/80 bg-[#090d16]">
        {/* Brand + Stripe Status */}
        <div className="border-b border-slate-800/80 px-4 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm shadow-indigo-500/30">
              <Zap className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-white">
                RailKit
              </div>
              <div className="text-[11px] text-slate-400">
                AI Token Billing OS
              </div>
            </div>
          </div>

          <div className="mt-3.5 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-2 text-[11px]">
            <div className="flex items-center gap-2">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  stripeStatus?.connected ? "bg-emerald-400" : "bg-amber-400"
                }`}
              />
              <span className="font-medium text-slate-200">
                {stripeStatus?.connected
                  ? stripeStatus.livemode
                    ? "Stripe Live Connected"
                    : "Stripe Sandbox Connected"
                  : "Stripe Disconnected"}
              </span>
            </div>
            {stripeStatus?.connected && stripeStatus.accountId && (
              <div className="mt-0.5 pl-4 font-mono text-[10px] text-slate-400">
                {stripeStatus.accountId}
              </div>
            )}
          </div>
        </div>

        {/* Onboarded Websites Switcher */}
        <div className="border-b border-slate-800/80 px-3 py-3">
          <div className="mb-2 flex items-center justify-between px-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Websites ({data?.projects.length ?? 0})
            </span>
            <button
              type="button"
              onClick={() => loadWorkspace(activeProject?.slug)}
              className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-slate-200"
              title="Refresh workspace"
            >
              <RefreshCw className="h-3 w-3" />
            </button>
          </div>

          <div className="space-y-1">
            {(data?.projects ?? []).map((proj) => {
              const isSelected = activeProject?.slug === proj.slug;
              return (
                <div
                  key={proj.id}
                  className={`group flex items-center justify-between rounded-lg px-2 py-1.5 transition ${
                    isSelected
                      ? "bg-indigo-500/15 text-white ring-1 ring-indigo-500/30"
                      : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedSlug(proj.slug)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={proj.faviconUrl}
                      alt=""
                      className="h-4 w-4 shrink-0 rounded bg-slate-900"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium">
                        {proj.name}
                      </div>
                      <div className="truncate text-[10px] text-slate-500">
                        {proj.domain}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteProject(proj.slug)}
                    className="ml-1 rounded p-1 text-slate-600 opacity-0 transition hover:bg-rose-500/15 hover:text-rose-400 group-hover:opacity-100"
                    title="Remove website"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setOnboardOpen(true)}
            className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400"
          >
            <Plus className="h-3.5 w-3.5" />
            Onboard Website
          </button>
        </div>

        {/* Project Navigation */}
        {activeProject && (
          <nav className="flex-1 space-y-1 px-3 py-3">
            <div className="mb-2 px-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {activeProject.name}
            </div>
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                    isActive
                      ? "bg-slate-800/90 text-white"
                      : "text-slate-400 hover:bg-slate-800/40 hover:text-slate-200"
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 ${
                      isActive ? "text-indigo-400" : "text-slate-500"
                    }`}
                  />
                  <span>{item.label}</span>
                  {item.liveDot && (
                    <span className="ml-auto relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        )}

        {/* Sidebar Footer */}
        <div className="border-t border-slate-800/80 px-4 py-3 text-[11px] text-slate-500">
          {/* Admin Session Pill */}
          <div className="mb-2.5">
            {!isAdmin ? (
              <button
                type="button"
                onClick={() => {
                  setAdminAuthError(null);
                  setAdminModalOpen(true);
                }}
                className="flex w-full items-center justify-between rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] font-semibold text-amber-300 transition hover:border-amber-400/50 hover:bg-amber-500/20"
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Lock className="h-3 w-3 shrink-0 text-amber-400" />
                  Admin Locked — Unlock
                </span>
                <KeyRound className="ml-1.5 h-3 w-3 shrink-0 text-amber-400" />
              </button>
            ) : (
              <div className="flex items-center justify-between rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-2 text-[11px] font-medium text-emerald-300">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Unlock className="h-3 w-3 shrink-0 text-emerald-400" />
                  Admin Unlocked ✓
                </span>
                {adminProtected && (
                  <button
                    type="button"
                    onClick={handleAdminSignOut}
                    disabled={adminAuthBusy}
                    className="ml-1.5 rounded p-0.5 text-emerald-300/80 transition hover:bg-emerald-500/20 hover:text-white disabled:opacity-50"
                    title="Lock / Sign Out Admin Session"
                  >
                    <LogOut className="h-3 w-3" />
                  </button>
                )}
              </div>
            )}
          </div>

          <a
            href="/pixelmint"
            target="_blank"
            rel="noopener noreferrer"
            className="mb-2.5 flex items-center justify-between rounded-lg border border-fuchsia-500/20 bg-fuchsia-500/10 px-2.5 py-2 text-[11px] font-medium text-fuchsia-200 transition hover:border-fuchsia-400/40 hover:bg-fuchsia-500/15 hover:text-white"
          >
            <span className="truncate">Open Sample Client Site (PixelMint)</span>
            <ExternalLink className="ml-1.5 h-3 w-3 shrink-0 text-fuchsia-300" />
          </a>
          <div>Stripe Export Guardrails: Active</div>
          <div className="mt-0.5 text-slate-600">USD · EUR · GBP · INR PPP</div>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto rk-ambient-bg">
        {loading ? (
          <div className="flex h-full min-h-screen items-center justify-center">
            <div className="flex items-center gap-2.5 text-sm text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
              Loading RailKit workspace...
            </div>
          </div>
        ) : !activeProject ? (
          /* Clean Empty State */
          <div className="flex min-h-screen items-center justify-center px-6 py-12">
            <div className="max-w-lg text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-400 ring-1 ring-indigo-500/30">
                <Globe className="h-6 w-6" />
              </div>
              <h1 className="mt-5 text-2xl font-semibold tracking-tight text-white">
                Monetize any AI website on Stripe in 30 seconds
              </h1>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-400">
                Enter any live website URL to automatically value your LLM
                tokens, provision a real Stripe Billing Meter & multi-currency
                credit packs (USD, EUR, GBP, INR + Geo-PPP), and ship a 1-line
                embeddable checkout widget + metered API.
              </p>

              <div className="mt-7 flex items-center justify-center">
                <button
                  type="button"
                  onClick={() => setOnboardOpen(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400"
                >
                  <Plus className="h-4 w-4" />
                  Onboard Your First Website
                </button>
              </div>

              <div className="mt-10 grid grid-cols-3 gap-3 text-left">
                {[
                  {
                    title: "Token Valuation",
                    desc: "Real 2026 model costs mapped to target gross margin.",
                  },
                  {
                    title: "CORS Metering API",
                    desc: "Sub-5ms credit checks with HTTP 402 circuit breaker.",
                  },
                  {
                    title: "1-Line Widget",
                    desc: "Drop-in <script> & white-labeled /p/[slug] portal.",
                  },
                ].map((f) => (
                  <div
                    key={f.title}
                    className="rounded-xl border border-slate-800/80 rk-surface p-3.5"
                  >
                    <div className="text-xs font-semibold text-white">
                      {f.title}
                    </div>
                    <div className="mt-1 text-[11px] leading-relaxed text-slate-400">
                      {f.desc}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* Active Project Workspace */
          <div className="mx-auto max-w-6xl px-6 py-7 lg:px-8">
            {/* Project Top Header */}
            <header className="flex flex-col gap-4 border-b border-slate-800/80 pb-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activeProject.faviconUrl}
                  alt={activeProject.name}
                  className="h-10 w-10 rounded-xl border border-slate-800 bg-slate-900 p-1"
                />
                <div>
                  <div className="flex items-center gap-2.5">
                    <h1 className="text-xl font-semibold tracking-tight text-white">
                      {activeProject.name}
                    </h1>
                    <a
                      href={activeProject.websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-full border border-slate-800 bg-slate-900/80 px-2.5 py-0.5 text-xs text-slate-400 hover:text-white"
                    >
                      {activeProject.domain}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {activeProject.description}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={activeProject.stripe.dashboardLinks.meter}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:text-white"
                >
                  Stripe Meter
                  <ExternalLink className="h-3 w-3" />
                </a>
                <a
                  href={`/p/${activeProject.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-400"
                >
                  Open Hosted Checkout
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </header>

            {/* ── OVERVIEW TAB ──────────────────────────────────────────── */}
            {activeTab === "overview" && (
              <div className="mt-6 space-y-6">
                {/* 4 KPI Cards */}
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-2xl border border-slate-800/90 rk-surface p-5">
                    <div className="text-xs font-medium text-slate-400">
                      Stripe Metered Revenue
                    </div>
                    <div className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
                      ${kpis.meteredRevenue.toFixed(4)}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      ${kpis.paidRevenue.toFixed(2)} prepaid checkout volume
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-800/90 rk-surface p-5">
                    <div className="text-xs font-medium text-slate-400">
                      LLM Provider COGS
                    </div>
                    <div className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
                      ${kpis.totalCogs.toFixed(4)}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      {kpis.meteredCalls} metered calls · {kpis.blockedCount}{" "}
                      blocked (402)
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-800/90 rk-surface p-5">
                    <div className="flex items-center justify-between text-xs font-medium text-slate-400">
                      <span>Live Gross Margin</span>
                      <span className="font-mono text-emerald-400">
                        Target {activeProject.targetMarginPercent}%
                      </span>
                    </div>
                    <div className="mt-2 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                      {kpis.grossMarginPct.toFixed(1)}%
                    </div>
                    <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-emerald-400 transition-all"
                        style={{
                          width: `${Math.min(100, Math.max(0, kpis.grossMarginPct))}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-800/90 rk-surface p-5">
                    <div className="text-xs font-medium text-slate-400">
                      Active End-Users & Credits
                    </div>
                    <div className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
                      {projectCustomers.length}{" "}
                      <span className="text-sm font-normal text-slate-400">
                        users
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-indigo-300 tabular-nums">
                      {kpis.totalRemainingCredits.toLocaleString()}{" "}
                      {activeProject.creditUnitName} available
                    </div>
                  </div>
                </div>

                {/* Recent Metered Token Usage Table */}
                <div className="rounded-2xl border border-slate-800/90 rk-surface">
                  <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4">
                    <div className="flex items-center gap-2">
                      <Activity className="h-4 w-4 text-indigo-400" />
                      <h2 className="text-sm font-semibold text-white">
                        Recent Metered Token Usage
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab("customers")}
                      className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
                    >
                      Open API Metering Tester →
                    </button>
                  </div>

                  {projectLogs.length === 0 ? (
                    <div className="px-5 py-10 text-center text-xs text-slate-400">
                      No metered API calls yet. Complete a checkout at{" "}
                      <a
                        href={`/p/${activeProject.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-indigo-300 underline"
                      >
                        /p/{activeProject.slug}
                      </a>{" "}
                      or send a request in{" "}
                      <button
                        type="button"
                        onClick={() => setActiveTab("customers")}
                        className="text-indigo-300 underline"
                      >
                        Customers & Metering
                      </button>
                      .
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-800/70 text-[11px] uppercase tracking-wider text-slate-500">
                            <th className="px-5 py-3">User</th>
                            <th className="px-4 py-3">Model</th>
                            <th className="px-4 py-3 text-right">Tokens (In/Out)</th>
                            <th className="px-4 py-3 text-right">Credits</th>
                            <th className="px-4 py-3 text-right">COGS → Billed</th>
                            <th className="px-4 py-3">Status</th>
                            <th className="px-5 py-3 text-right">Latency</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60">
                          {projectLogs.slice(0, 15).map((log) => (
                            <tr
                              key={log.id}
                              className="hover:bg-slate-900/40"
                            >
                              <td className="px-5 py-3 font-mono text-slate-200">
                                {log.externalUserId}
                              </td>
                              <td className="px-4 py-3 font-mono text-slate-300">
                                {log.modelId}
                              </td>
                              <td className="px-4 py-3 text-right font-mono text-slate-400 tabular-nums">
                                {log.inputTokens.toLocaleString()} /{" "}
                                {log.outputTokens.toLocaleString()}
                              </td>
                              <td className="px-4 py-3 text-right font-mono font-medium text-indigo-300 tabular-nums">
                                {log.status === "metered"
                                  ? `-${log.creditsDeducted.toLocaleString()}`
                                  : "0"}
                              </td>
                              <td className="px-4 py-3 text-right font-mono tabular-nums">
                                <span className="text-slate-400">
                                  ${log.providerCostUsd.toFixed(5)}
                                </span>{" "}
                                <span className="text-slate-600">→</span>{" "}
                                <span className="text-emerald-300">
                                  ${log.billedUsd.toFixed(4)}
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                {log.status === "metered" ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                                    200 Metered
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-300">
                                    402 Blocked
                                  </span>
                                )}
                              </td>
                              <td className="px-5 py-3 text-right font-mono text-slate-400 tabular-nums">
                                {log.latencyMs}ms
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ── LIVE AI GATEWAY TAB ───────────────────────────────────── */}
            {activeTab === "gateway" && (
              <div className="mt-6 space-y-6">
                {/* 1-Line Drop-In baseURL Snippets */}
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-2xl border border-indigo-500/30 bg-indigo-950/15 p-5">
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                          <h2 className="text-xs font-semibold uppercase tracking-wider text-white">
                            OpenAI SDK — 1-Line Drop-In baseURL
                          </h2>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          Swap <code className="font-mono text-indigo-300">baseURL</code> to intercept real <code className="font-mono text-indigo-300">usage.prompt_tokens</code> &amp; meter to Stripe.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText("gw-openai", openaiGatewaySnippet)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
                      >
                        {copiedId === "gw-openai" ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/90 p-3.5 font-mono text-[11px] leading-relaxed text-slate-200">
                      {openaiGatewaySnippet}
                    </pre>
                  </div>

                  <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/15 p-5">
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                          <h2 className="text-xs font-semibold uppercase tracking-wider text-white">
                            Google Gemini — Live Billing Proxy
                          </h2>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          Intercepts live <code className="font-mono text-emerald-300">usageMetadata</code> tokens, deducts credits &amp; returns <code className="font-mono text-emerald-300">X-RailKit-*</code> headers.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText("gw-gemini", geminiGatewaySnippet)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
                      >
                        {copiedId === "gw-gemini" ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/90 p-3.5 font-mono text-[11px] leading-relaxed text-slate-200">
                      {geminiGatewaySnippet}
                    </pre>
                  </div>
                </div>

                {/* Live Real-Time Gateway Console */}
                <div className="rounded-2xl border border-slate-800/90 rk-surface p-5">
                  <div className="flex flex-col gap-3 border-b border-slate-800/80 pb-4 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="relative flex h-2.5 w-2.5">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
                        </span>
                        <h2 className="text-sm font-semibold text-white">
                          Live Real-Time AI Gateway Console
                        </h2>
                        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                          LIVE GEMINI + STRIPE METER
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">
                        Send a real prompt through <code className="font-mono text-slate-300">/api/gateway/gemini</code> to watch &lt;5ms pre-flight checks, live Gemini token interception, dynamic margin billing, and real Stripe Meter Events.
                      </p>
                    </div>

                    {/* 1-Click Demo Controls */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={gwGrantBusy !== null}
                        onClick={() => handleGatewayDemoGrant("grant")}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/30 transition hover:bg-emerald-500/25 disabled:opacity-50"
                      >
                        {gwGrantBusy === "grant" ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                        {projectCustomers.some((c) => c.externalUserId === gwUserId)
                          ? "Grant +50 Credits"
                          : "Create Test User (50 Credits)"}
                      </button>

                      <button
                        type="button"
                        disabled={gwGrantBusy !== null || projectCustomers.length === 0}
                        onClick={() => handleGatewayDemoGrant("drain")}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-300 ring-1 ring-rose-500/30 transition hover:bg-rose-500/25 disabled:opacity-50"
                      >
                        {gwGrantBusy === "drain" ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5" />
                        )}
                        Drain to 0 Credits (Test 402)
                      </button>
                    </div>
                  </div>

                  {gwNotice && (
                    <div className="mt-4 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-2.5 text-xs text-indigo-200">
                      {gwNotice}
                    </div>
                  )}

                  <form onSubmit={handleSendGatewayPrompt} className="mt-4 space-y-4">
                    {/* Customer Selector + Quick Prompt Chips */}
                    <div className="grid gap-3 md:grid-cols-12">
                      <div className="md:col-span-5">
                        <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400">
                          End-User (x-railkit-user)
                        </label>
                        {projectCustomers.length > 0 ? (
                          <select
                            value={gwUserId}
                            onChange={(e) => setGwUserId(e.target.value)}
                            className="w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                          >
                            {projectCustomers.map((c) => {
                              const rem = Math.max(0, c.creditsGranted - c.creditsUsed);
                              return (
                                <option key={c.id} value={c.externalUserId}>
                                  {c.externalUserId} — {rem.toLocaleString()} {activeProject.creditUnitName} left ({c.region})
                                </option>
                              );
                            })}
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={gwUserId}
                            onChange={(e) => setGwUserId(e.target.value)}
                            placeholder="demo_user_1"
                            className="w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2.5 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                          />
                        )}
                      </div>

                      <div className="md:col-span-7">
                        <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400">
                          Quick Prompt Presets (Watch Dynamic Token Billing)
                        </label>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setGwPrompt(
                                "In 2 concise sentences, explain why AI startups need real-time token metering and prepaid credit gates."
                              )
                            }
                            className="rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs text-slate-200 transition hover:border-indigo-500/50 hover:text-white"
                          >
                            ⚡ Short prompt (~40 tokens)
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setGwPrompt(
                                "Write a detailed 5-paragraph architectural guide explaining how an AI SaaS company can implement a real-time token billing proxy with sub-5ms prepaid balance checks, HTTP 402 circuit breakers, dynamic provider cost + gross margin calculation, and idempotent Stripe Billing Meter events."
                              )
                            }
                            className="rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs text-slate-200 transition hover:border-indigo-500/50 hover:text-white"
                          >
                            📄 Long essay (~600 tokens)
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Prompt Textarea */}
                    <div>
                      <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-400">
                        Live Prompt (Sent to Real Google Gemini via RailKit Proxy)
                      </label>
                      <textarea
                        rows={3}
                        value={gwPrompt}
                        onChange={(e) => setGwPrompt(e.target.value)}
                        placeholder="Ask Gemini anything..."
                        className="w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 text-xs leading-relaxed text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="text-[11px] text-slate-500">
                        Target margin:{" "}
                        <span className="font-mono text-indigo-300">
                          {activeProject.targetMarginPercent}%
                        </span>{" "}
                        · Credit price:{" "}
                        <span className="font-mono text-slate-300">
                          ${activeProject.creditPriceUsd.toFixed(4)}
                        </span>{" "}
                        · Meter:{" "}
                        <span className="font-mono text-slate-300">
                          {activeProject.stripe.meterEventName}
                        </span>
                      </div>

                      <button
                        type="submit"
                        disabled={gwBusy || !gwPrompt.trim()}
                        className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:from-indigo-400 hover:to-violet-500 disabled:opacity-60"
                      >
                        {gwBusy ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Proxying to Live Gemini &amp; Metering to Stripe...
                          </>
                        ) : (
                          <>
                            <Send className="h-3.5 w-3.5" />
                            Send Through RailKit Proxy → Live Gemini
                          </>
                        )}
                      </button>
                    </div>
                  </form>

                  {/* Live Gateway Response Panel */}
                  {gwResponse && (
                    <div className="mt-6">
                      {gwResponse.status === 402 ? (
                        /* HTTP 402 Payment Required Circuit-Breaker Card */
                        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/25 p-5">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex items-center gap-2.5">
                              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/20 text-rose-400">
                                <ShieldAlert className="h-5 w-5" />
                              </div>
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="rounded-md bg-rose-500/20 px-2 py-0.5 font-mono text-xs font-bold text-rose-300">
                                    HTTP 402 Payment Required
                                  </span>
                                  <span className="font-mono text-[11px] text-slate-400">
                                    Blocked in {gwResponse.latencyMs ?? "<1"}ms (Upstream AI NOT called · $0.00 wasted)
                                  </span>
                                </div>
                                <p className="mt-1 text-xs text-rose-200/90">
                                  {gwResponse.message ||
                                    "Insufficient credit balance. Top up via Stripe Checkout to continue."}
                                </p>
                              </div>
                            </div>

                            {gwResponse.topupUrl && (
                              <a
                                href={gwResponse.topupUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400"
                              >
                                Top Up via Stripe Checkout
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </div>

                          <div className="mt-4 grid gap-3 lg:grid-cols-2">
                            <div className="rounded-xl border border-rose-500/20 bg-slate-950/80 p-3.5">
                              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-rose-300">
                                402 JSON Response Body
                              </div>
                              <pre className="overflow-x-auto font-mono text-[11px] text-rose-100">
                                {JSON.stringify(gwResponse.rawBody, null, 2)}
                              </pre>
                            </div>
                            <div className="rounded-xl border border-rose-500/20 bg-slate-950/80 p-3.5">
                              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                X-RailKit-* Response Headers
                              </div>
                              <div className="space-y-1 font-mono text-[11px]">
                                {Object.entries(gwResponse.headers).map(([k, v]) => (
                                  <div key={k} className="flex justify-between gap-2">
                                    <span className="text-slate-400">{k}:</span>
                                    <span className="truncate text-rose-300">{v}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      ) : !gwResponse.ok ? (
                        <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-4 text-xs text-amber-200">
                          <div className="font-mono font-semibold">
                            HTTP {gwResponse.status} — {gwResponse.error || "Gateway Error"}
                          </div>
                          <p className="mt-1 text-amber-200/80">
                            {gwResponse.message || JSON.stringify(gwResponse.rawBody)}
                          </p>
                        </div>
                      ) : (
                        /* HTTP 200 OK Side-by-Side Live Result Panel */
                        <div className="grid gap-4 lg:grid-cols-2">
                          {/* Left: Live Gemini Response + Raw usageMetadata */}
                          <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-950/75 p-5">
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
                                    HTTP 200 OK
                                  </span>
                                  <span className="text-xs font-semibold text-white">
                                    Live Google Gemini Response
                                  </span>
                                </div>
                                {gwResponse.modelUsed && (
                                  <span className="rounded-md border border-slate-800 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-indigo-300">
                                    {gwResponse.modelUsed}
                                  </span>
                                )}
                              </div>

                              <div className="mt-3 max-h-64 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-800/80 bg-slate-900/50 p-3.5 text-xs leading-relaxed text-slate-200">
                                {gwResponse.responseText || "(Empty response)"}
                              </div>
                            </div>

                            {/* Raw Intercepted usageMetadata */}
                            <div className="mt-4 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5">
                              <div className="mb-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                <span>Intercepted Live Gemini usageMetadata</span>
                                <span className="font-mono text-emerald-400">
                                  {gwResponse.usage?.totalTokens.toLocaleString() ?? 0} total tokens
                                </span>
                              </div>
                              <div className="grid grid-cols-2 gap-2 font-mono text-xs">
                                <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2">
                                  <div className="text-[10px] text-slate-500">promptTokenCount</div>
                                  <div className="mt-0.5 text-sm font-bold text-white tabular-nums">
                                    {gwResponse.usage?.inputTokens.toLocaleString() ?? 0}
                                  </div>
                                </div>
                                <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2">
                                  <div className="text-[10px] text-slate-500">candidatesTokenCount</div>
                                  <div className="mt-0.5 text-sm font-bold text-white tabular-nums">
                                    {gwResponse.usage?.outputTokens.toLocaleString() ?? 0}
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Right: Real-Time RailKit Billing Receipt + X-RailKit-* Headers */}
                          <div className="rounded-2xl border border-indigo-500/30 bg-indigo-950/15 p-5">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                                Real-Time RailKit Billing Receipt
                              </span>
                              <span className="font-mono text-[11px] text-emerald-300">
                                Pre-flight: {gwResponse.billing?.latencyMs ?? 0}ms
                              </span>
                            </div>

                            <div className="mt-3 grid grid-cols-3 gap-2.5">
                              <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                                <div className="text-[10px] text-slate-500">Provider Cost</div>
                                <div className="mt-1 font-mono text-sm font-bold text-slate-200 tabular-nums">
                                  ${(gwResponse.billing?.providerCostUsd ?? 0).toFixed(6)}
                                </div>
                              </div>
                              <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                                <div className="text-[10px] text-slate-500">Billed to User</div>
                                <div className="mt-1 font-mono text-sm font-bold text-indigo-300 tabular-nums">
                                  ${(gwResponse.billing?.billedUsd ?? 0).toFixed(6)}
                                </div>
                              </div>
                              <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                                <div className="text-[10px] text-slate-500">Gross Margin</div>
                                <div className="mt-1 font-mono text-sm font-bold text-emerald-400 tabular-nums">
                                  +${(gwResponse.billing?.marginUsd ?? 0).toFixed(6)}
                                </div>
                              </div>
                            </div>

                            <div className="mt-3 grid grid-cols-2 gap-2.5">
                              <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                                <div className="text-[10px] text-slate-500">Credits Deducted</div>
                                <div className="mt-1 font-mono text-base font-bold text-white tabular-nums">
                                  -{gwResponse.billing?.creditsDeducted.toLocaleString() ?? 0}{" "}
                                  <span className="text-[11px] font-normal text-slate-400">
                                    {activeProject.creditUnitName}
                                  </span>
                                </div>
                              </div>
                              <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                                <div className="text-[10px] text-slate-500">Remaining Balance</div>
                                <div className="mt-1 font-mono text-base font-bold text-emerald-300 tabular-nums">
                                  {gwResponse.billing?.remainingCredits.toLocaleString() ?? 0}{" "}
                                  <span className="text-[11px] font-normal text-slate-400">
                                    {activeProject.creditUnitName}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Stripe Meter Event ID */}
                            <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-950/20 px-3.5 py-2.5">
                              <div className="min-w-0">
                                <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                                  Stripe Billing Meter Event Fired
                                </div>
                                <div className="mt-0.5 truncate font-mono text-[11px] text-emerald-200">
                                  {gwResponse.billing?.stripeMeterEventId || "Local ledger only"}
                                </div>
                              </div>
                              <a
                                href={activeProject.stripe.dashboardLinks.meter}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/25"
                              >
                                Stripe
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            </div>

                            {/* Live X-RailKit-* HTTP Headers */}
                            <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/85 p-3">
                              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                Live X-RailKit-* HTTP Response Headers
                              </div>
                              <div className="max-h-36 space-y-1 overflow-y-auto font-mono text-[10px]">
                                {Object.entries(gwResponse.headers).map(([k, v]) => (
                                  <div key={k} className="flex justify-between gap-2">
                                    <span className="text-slate-500">{k}:</span>
                                    <span className="truncate text-indigo-200">{v}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ── TOKEN VALUATION TAB ───────────────────────────────────── */}
            {activeTab === "valuation" && (
              <div className="mt-6 space-y-6">
                {/* Margin & Model Controls */}
                <div className="rounded-2xl border border-slate-800/90 rk-surface p-5">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 className="text-sm font-semibold text-white">
                        Margin & Model Configuration
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-400">
                        Adjust your target gross margin and active AI models.
                        Token rates update instantly for API metering.
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      {valuationSaved && !savingValuation && (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300">
                          <Check className="h-3.5 w-3.5" />
                          Saved ✓
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={savingValuation}
                        onClick={handleSaveValuation}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-60"
                      >
                        {savingValuation ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        Save Margin &amp; Rate Card
                      </button>
                    </div>
                  </div>

                  <div className="mt-5 grid gap-5 lg:grid-cols-3">
                    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300">
                          Target Gross Margin
                        </span>
                        <span className="font-mono text-base font-bold text-indigo-300">
                          {draftMargin}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={20}
                        max={90}
                        value={draftMargin}
                        onChange={(e) => setDraftMargin(Number(e.target.value))}
                        className="mt-3 w-full accent-indigo-500"
                      />
                      <div className="mt-1 flex justify-between text-[10px] text-slate-500">
                        <span>20%</span>
                        <span>Markup: {(1 / (1 - draftMargin / 100)).toFixed(2)}x</span>
                        <span>90%</span>
                      </div>
                    </div>

                    <div className="lg:col-span-2 flex flex-wrap gap-2 content-start">
                      {AI_MODELS.map((m) => {
                        const active = draftModels.includes(m.id);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() =>
                              setDraftModels((prev) =>
                                prev.includes(m.id)
                                  ? prev.length > 1
                                    ? prev.filter((id) => id !== m.id)
                                    : prev
                                  : [...prev, m.id]
                              )
                            }
                            className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                              active
                                ? "border-indigo-500/60 bg-indigo-500/15 text-white"
                                : "border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700"
                            }`}
                          >
                            <div className="font-semibold">{m.name}</div>
                            <div className="font-mono text-[10px] text-slate-400">
                              ${m.inputCostPer1MUsd} / ${m.outputCostPer1MUsd} per 1M
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Token Valuation Rate Card Table */}
                <div className="rounded-2xl border border-slate-800/90 rk-surface overflow-hidden">
                  <div className="border-b border-slate-800/80 px-5 py-4">
                    <h2 className="text-sm font-semibold text-white">
                      Token Valuation Rate Card (1 credit = $
                      {activeProject.creditPriceUsd.toFixed(3)})
                    </h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-800/70 text-[11px] uppercase tracking-wider text-slate-500">
                          <th className="px-5 py-3">AI Model</th>
                          <th className="px-4 py-3 text-right">
                            Provider Cost / 1M (In / Out)
                          </th>
                          <th className="px-4 py-3 text-right">
                            Billed Rate / 1M (In / Out)
                          </th>
                          <th className="px-4 py-3 text-right">
                            Credits / 1K (In / Out)
                          </th>
                          <th className="px-5 py-3 text-right">Gross Margin</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {draftModels.map((id) => {
                          const rc = computeModelRateCard(
                            id,
                            draftMargin,
                            activeProject.creditPriceUsd
                          );
                          return (
                            <tr key={id} className="hover:bg-slate-900/40">
                              <td className="px-5 py-3">
                                <div className="font-semibold text-white">
                                  {rc.modelName}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {rc.provider} · {rc.tier}
                                </div>
                              </td>
                              <td className="px-4 py-3 text-right font-mono text-slate-400 tabular-nums">
                                ${rc.providerInputPer1MUsd.toFixed(2)} / $
                                {rc.providerOutputPer1MUsd.toFixed(2)}
                              </td>
                              <td className="px-4 py-3 text-right font-mono text-white tabular-nums">
                                ${rc.billedPer1MInputUsd.toFixed(2)} / $
                                {rc.billedPer1MOutputUsd.toFixed(2)}
                              </td>
                              <td className="px-4 py-3 text-right font-mono text-indigo-300 tabular-nums">
                                {rc.creditsPer1KInput} / {rc.creditsPer1KOutput}
                              </td>
                              <td className="px-5 py-3 text-right font-mono font-semibold text-emerald-400 tabular-nums">
                                {rc.targetMarginPercent}%
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Interactive Token Cost Calculator */}
                <div className="rounded-2xl border border-slate-800/90 rk-surface p-5">
                  <h2 className="text-sm font-semibold text-white">
                    Interactive Token Cost Calculator
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Simulate any LLM call to inspect exact provider cost,
                    credits deducted, customer price, and gross profit.
                  </p>

                  <div className="mt-5 grid gap-5 lg:grid-cols-2">
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs text-slate-400">
                          Model
                        </label>
                        <select
                          value={calcModelId}
                          onChange={(e) => setCalcModelId(e.target.value)}
                          className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                        >
                          {AI_MODELS.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} (${m.inputCostPer1MUsd}/1M in · $
                              {m.outputCostPer1MUsd}/1M out)
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-400">Input Tokens</span>
                          <span className="font-mono text-white">
                            {calcInputTokens.toLocaleString()}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={500}
                          max={250000}
                          step={500}
                          value={calcInputTokens}
                          onChange={(e) =>
                            setCalcInputTokens(Number(e.target.value))
                          }
                          className="mt-2 w-full accent-indigo-500"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-400">Output Tokens</span>
                          <span className="font-mono text-white">
                            {calcOutputTokens.toLocaleString()}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={200}
                          max={64000}
                          step={200}
                          value={calcOutputTokens}
                          onChange={(e) =>
                            setCalcOutputTokens(Number(e.target.value))
                          }
                          className="mt-2 w-full accent-indigo-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                        <div className="text-[11px] text-slate-400">
                          Provider Cost (COGS)
                        </div>
                        <div className="mt-1.5 font-mono text-xl font-bold text-white tabular-nums">
                          ${calcResult.providerCostUsd.toFixed(5)}
                        </div>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                        <div className="text-[11px] text-slate-400">
                          Customer Billed
                        </div>
                        <div className="mt-1.5 font-mono text-xl font-bold text-indigo-300 tabular-nums">
                          ${calcResult.billedUsd.toFixed(4)}
                        </div>
                      </div>
                      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                        <div className="text-[11px] text-slate-400">
                          {activeProject.creditUnitName} Required
                        </div>
                        <div className="mt-1.5 font-mono text-xl font-bold text-white tabular-nums">
                          {calcResult.creditsRequired.toLocaleString()}
                        </div>
                      </div>
                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                        <div className="text-[11px] text-emerald-300/80">
                          Net Profit ({calcResult.marginPercent}%)
                        </div>
                        <div className="mt-1.5 font-mono text-xl font-bold text-emerald-300 tabular-nums">
                          +${calcResult.marginUsd.toFixed(5)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Provisioned Credit Packs Grid */}
                <div className="grid gap-4 md:grid-cols-3">
                  {activeProject.packs.map((pack) => {
                    const inrPpp = Math.round(
                      pack.priceInr *
                        (1 - activeProject.geoPppDiscountPercent / 100)
                    );
                    return (
                      <div
                        key={pack.id}
                        className="rounded-2xl border border-slate-800/90 rk-surface p-5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-white">
                            {pack.name}
                          </span>
                          <span className="font-mono text-xs text-indigo-300">
                            {pack.credits.toLocaleString()}{" "}
                            {activeProject.creditUnitName}
                          </span>
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2 font-mono text-xs text-slate-300">
                          <div>USD: ${pack.priceUsd}</div>
                          <div>EUR: €{pack.priceEur}</div>
                          <div>GBP: £{pack.priceGbp}</div>
                          <div className="text-emerald-300">
                            INR PPP: ₹{inrPpp.toLocaleString("en-IN")}
                          </div>
                        </div>
                        {pack.stripePriceId && (
                          <div className="mt-3 border-t border-slate-800/80 pt-2.5 font-mono text-[11px] text-slate-500">
                            {pack.stripePriceId}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ── CUSTOMERS & METERING TAB ──────────────────────────────── */}
            {activeTab === "customers" && (
              <div className="mt-6 space-y-6">
                {/* Live API Metering Tester */}
                <div className="rounded-2xl border border-slate-800/90 rk-surface p-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-sm font-semibold text-white">
                        Live API Metering Tester (POST /api/v1/meter)
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-400">
                        Executes a real authenticated request using{" "}
                        <code className="font-mono text-indigo-300">
                          x-api-key
                        </code>
                        , deducts credits, emits a Stripe Billing Meter Event,
                        and enforces the HTTP 402 circuit breaker.
                      </p>
                    </div>
                  </div>

                  <form
                    onSubmit={handleTestMeter}
                    className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end"
                  >
                    <div>
                      <label className="block text-[11px] text-slate-400">
                        User ID
                      </label>
                      <input
                        type="text"
                        value={meterUserId}
                        onChange={(e) => setMeterUserId(e.target.value)}
                        placeholder="user_123"
                        className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400">
                        AI Model
                      </label>
                      <select
                        value={meterModelId}
                        onChange={(e) => setMeterModelId(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950/80 px-2.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                      >
                        {AI_MODELS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400">
                        Input Tokens
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={meterInTokens}
                        onChange={(e) =>
                          setMeterInTokens(Number(e.target.value))
                        }
                        className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400">
                        Output Tokens
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={meterOutTokens}
                        onChange={(e) =>
                          setMeterOutTokens(Number(e.target.value))
                        }
                        className="mt-1 w-full rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={meteringBusy}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-60"
                    >
                      {meteringBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                      Send Meter Event
                    </button>
                  </form>

                  {meterResponse && (
                    <div
                      className={`mt-4 rounded-xl border p-4 ${
                        meterResponse.status === 200
                          ? "border-emerald-500/30 bg-emerald-500/10"
                          : "border-rose-500/30 bg-rose-500/10"
                      }`}
                    >
                      <div className="mb-2 flex items-center justify-between text-xs font-semibold">
                        <span
                          className={
                            meterResponse.status === 200
                              ? "text-emerald-300"
                              : "text-rose-300"
                          }
                        >
                          HTTP {meterResponse.status}{" "}
                          {meterResponse.status === 200
                            ? "OK — Metered to Stripe"
                            : "Payment Required — Circuit Breaker Tripped"}
                        </span>
                        {meterResponse.status === 402 &&
                          typeof meterResponse.body.topupUrl === "string" && (
                            <a
                              href={meterResponse.body.topupUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-indigo-300 underline"
                            >
                              Open Top-Up Checkout ↗
                            </a>
                          )}
                      </div>
                      <pre className="overflow-x-auto rounded-lg bg-slate-950/80 p-3 font-mono text-[11px] text-slate-200">
                        {JSON.stringify(meterResponse.body, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>

                {/* Customers Table */}
                <div className="rounded-2xl border border-slate-800/90 rk-surface overflow-hidden">
                  <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4">
                    <h2 className="text-sm font-semibold text-white">
                      End-Users ({projectCustomers.length})
                    </h2>
                    <a
                      href={`/p/${activeProject.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
                    >
                      Checkout New User at /p/{activeProject.slug} ↗
                    </a>
                  </div>

                  {projectCustomers.length === 0 ? (
                    <div className="px-5 py-10 text-center text-xs text-slate-400">
                      No end-users have checked out yet. Open{" "}
                      <a
                        href={`/p/${activeProject.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-indigo-300 underline"
                      >
                        /p/{activeProject.slug}
                      </a>{" "}
                      to complete a live Stripe Checkout.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-800/70 text-[11px] uppercase tracking-wider text-slate-500">
                            <th className="px-5 py-3">User / Email</th>
                            <th className="px-4 py-3">Region</th>
                            <th className="px-4 py-3">Credit Balance</th>
                            <th className="px-4 py-3">License Key</th>
                            <th className="px-5 py-3 text-right">
                              Paid / Token Cost
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60">
                          {projectCustomers.map((c) => {
                            const remaining = Math.max(
                              0,
                              c.creditsGranted - c.creditsUsed
                            );
                            const pct =
                              c.creditsGranted > 0
                                ? Math.min(
                                    100,
                                    (remaining / c.creditsGranted) * 100
                                  )
                                : 0;
                            return (
                              <tr key={c.id} className="hover:bg-slate-900/40">
                                <td className="px-5 py-3">
                                  <div className="font-mono font-medium text-white">
                                    {c.externalUserId}
                                  </div>
                                  <div className="text-[11px] text-slate-400">
                                    {c.email}
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  <span className="rounded-md border border-slate-800 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                                    {c.region} · {c.currency.toUpperCase()}
                                  </span>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="font-mono text-white tabular-nums">
                                    {remaining.toLocaleString()} /{" "}
                                    {c.creditsGranted.toLocaleString()}
                                  </div>
                                  <div className="mt-1 h-1.5 w-28 overflow-hidden rounded-full bg-slate-800">
                                    <div
                                      className="h-full rounded-full bg-indigo-400"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-300">
                                    <KeyRound className="h-3 w-3 text-indigo-400" />
                                    {c.licenseKey.slice(0, 16)}…
                                  </div>
                                </td>
                                <td className="px-5 py-3 text-right font-mono tabular-nums">
                                  <div className="text-emerald-300">
                                    ${c.totalPaidUsd.toFixed(2)} paid
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    ${c.totalTokenCostUsd.toFixed(5)} COGS
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ── EMBED & API TAB ───────────────────────────────────────── */}
            {activeTab === "embed" && (
              <div className="mt-6 space-y-6">
                {/* Credentials & Hosted URL */}
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-2xl border border-slate-800/90 rk-surface p-5">
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Project API Key (Server-Side Metering)
                    </div>
                    <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5">
                      <code className="truncate font-mono text-xs text-indigo-300">
                        {displayApiKey}
                      </code>
                      {isAdmin && activeProject.apiKey ? (
                        <button
                          type="button"
                          onClick={() => copyText("apikey", activeProject.apiKey)}
                          className="shrink-0 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
                        >
                          {copiedId === "apikey" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setAdminAuthError(null);
                            setAdminModalOpen(true);
                          }}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25"
                        >
                          <Lock className="h-3 w-3" />
                          Unlock Admin to Reveal Key
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-800/90 rk-surface p-5">
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Hosted White-Labeled Checkout Portal
                    </div>
                    <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5">
                      <code className="truncate font-mono text-xs text-emerald-300">
                        {hostedUrl}
                      </code>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => copyText("portal", hostedUrl)}
                          className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
                        >
                          {copiedId === "portal" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <a
                          href={`/p/${activeProject.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg bg-indigo-500/20 px-2.5 py-1 text-xs font-medium text-indigo-300 hover:bg-indigo-500/30"
                        >
                          Open ↗
                        </a>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 1-Line AI Billing Gateway baseURL */}
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/15 p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-emerald-400" />
                        <h2 className="text-sm font-semibold text-white">
                          1-Line AI Billing Proxy (Zero-Code Token Metering)
                        </h2>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-400">
                        Skip manual token counting. Point your OpenAI SDK{" "}
                        <code className="font-mono text-emerald-300">baseURL</code> or Gemini requests at RailKit for automatic &lt;5ms HTTP 402 blocking, real token interception, and Stripe Meter Events.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab("gateway")}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500/20 px-3.5 py-2 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/40 transition hover:bg-emerald-500/30"
                    >
                      <Radio className="h-3.5 w-3.5" />
                      Open Live Gateway Console →
                    </button>
                  </div>

                  <div className="mt-3.5 grid gap-3 lg:grid-cols-2">
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/90 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <div className="text-[10px] uppercase tracking-wider text-slate-500">
                          OpenAI SDK baseURL
                        </div>
                        <code className="block truncate font-mono text-xs text-emerald-300">
                          {appOrigin}/api/gateway/openai
                        </code>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          copyText("embed-gw-openai", `${appOrigin}/api/gateway/openai`)
                        }
                        className="shrink-0 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
                      >
                        {copiedId === "embed-gw-openai" ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/90 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <div className="text-[10px] uppercase tracking-wider text-slate-500">
                          Google Gemini Proxy URL
                        </div>
                        <code className="block truncate font-mono text-xs text-indigo-300">
                          {appOrigin}/api/gateway/gemini
                        </code>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          copyText("embed-gw-gemini", `${appOrigin}/api/gateway/gemini`)
                        }
                        className="shrink-0 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
                      >
                        {copiedId === "embed-gw-gemini" ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>
                </div>

                {/* 1-Line Drop-In Widget */}
                <div className="rounded-2xl border border-indigo-500/30 bg-indigo-950/20 p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 className="text-sm font-semibold text-white">
                        1-Line Drop-In Checkout Widget (Works on ANY Website)
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-400">
                        Paste this single{" "}
                        <code className="font-mono text-indigo-300">
                          &lt;script&gt;
                        </code>{" "}
                        tag into {activeProject.domain} to render a live credit
                        balance pill & Stripe checkout modal.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setWidgetMounted((v) => !v)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                        widgetMounted
                          ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                          : "bg-indigo-500 text-white hover:bg-indigo-400"
                      }`}
                    >
                      <Zap className="h-3.5 w-3.5" />
                      {widgetMounted
                        ? "Live Widget Active (Bottom-Right) — Hide"
                        : "Test Live Widget Right Here"}
                    </button>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/90 p-3.5">
                    <code className="overflow-x-auto font-mono text-xs text-indigo-200">
                      {embedSnippet}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyText("embed", embedSnippet)}
                      className="shrink-0 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
                    >
                      {copiedId === "embed" ? "Copied" : "Copy"}
                    </button>
                  </div>
                </div>

                {/* cURL & TypeScript Snippets */}
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-2xl border border-slate-800/90 rk-surface p-5">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                        cURL — Meter Token Usage
                      </h3>
                      <button
                        type="button"
                        onClick={() => copyText("curl", curlMeterSnippet)}
                        className="text-xs text-indigo-400 hover:text-indigo-300"
                      >
                        {copiedId === "curl" ? "Copied!" : "Copy"}
                      </button>
                    </div>
                    <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 font-mono text-[11px] leading-relaxed text-slate-200">
                      {curlMeterSnippet}
                    </pre>
                  </div>

                  <div className="rounded-2xl border border-slate-800/90 rk-surface p-5">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                        TypeScript / Node — Gatekeeper Middleware
                      </h3>
                      <button
                        type="button"
                        onClick={() => copyText("ts", tsMeterSnippet)}
                        className="text-xs text-indigo-400 hover:text-indigo-300"
                      >
                        {copiedId === "ts" ? "Copied!" : "Copy"}
                      </button>
                    </div>
                    <pre className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 font-mono text-[11px] leading-relaxed text-slate-200">
                      {tsMeterSnippet}
                    </pre>
                  </div>
                </div>
              </div>
            )}

            {/* ── STRIPE BILLING TAB ────────────────────────────────────── */}
            {activeTab === "billing" && (
              <div className="mt-6 space-y-6">
                {/* Provisioned Stripe Objects */}
                <div className="rounded-2xl border border-slate-800/90 rk-surface p-5">
                  <h2 className="text-sm font-semibold text-white">
                    Live Stripe Sandbox Resources
                  </h2>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {[
                      {
                        label: "Billing Meter",
                        value: activeProject.stripe.meterId,
                        sub: activeProject.stripe.meterEventName,
                        href: activeProject.stripe.dashboardLinks.meter,
                      },
                      {
                        label: "Product",
                        value: activeProject.stripe.productId,
                        sub: `${activeProject.packs.length} pack prices + metered overage`,
                        href: activeProject.stripe.dashboardLinks.product,
                      },
                      {
                        label: "Geo-PPP Promo Code",
                        value: activeProject.stripe.promoCodeId || activeProject.stripe.promoCode,
                        sub: `Code: ${activeProject.stripe.promoCode} · ${activeProject.geoPppDiscountPercent}% off INR · ${activeProject.stripe.couponId}`,
                        href: activeProject.stripe.dashboardLinks.coupon,
                      },
                    ].map((obj) => (
                      <a
                        key={obj.label}
                        href={obj.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group rounded-xl border border-slate-800 bg-slate-950/70 p-4 transition hover:border-indigo-500/50"
                      >
                        <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400">
                          <span>{obj.label}</span>
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium normal-case text-indigo-400 group-hover:text-indigo-300">
                            Stripe ↗
                          </span>
                        </div>
                        <div className="mt-1.5 truncate font-mono text-xs font-semibold text-white">
                          {obj.value}
                        </div>
                        <div className="mt-1 truncate text-[11px] text-slate-500">
                          {obj.sub}
                        </div>
                      </a>
                    ))}
                  </div>

                  {/* Credit Pack Stripe Price IDs */}
                  <div className="mt-4 border-t border-slate-800/80 pt-4">
                    <div className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Stripe Credit Pack &amp; Metered Price IDs
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                      {activeProject.packs.map((pack) => {
                        const priceUrl = pack.stripePriceId
                          ? `https://dashboard.stripe.com${stripeStatus?.livemode ? "" : "/test"}/prices/${pack.stripePriceId}`
                          : activeProject.stripe.dashboardLinks.product;
                        return (
                          <a
                            key={pack.id}
                            href={priceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group rounded-xl border border-slate-800/80 bg-slate-950/60 p-3 transition hover:border-indigo-500/50"
                          >
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-semibold text-slate-200">
                                {pack.name} (${pack.priceUsd})
                              </span>
                              <span className="text-[10px] font-medium text-indigo-400 group-hover:text-indigo-300">
                                Stripe ↗
                              </span>
                            </div>
                            <div className="mt-1 truncate font-mono text-[11px] text-slate-300">
                              {pack.stripePriceId || "Not provisioned"}
                            </div>
                            <div className="mt-0.5 text-[10px] text-slate-500">
                              {pack.credits.toLocaleString()} {activeProject.creditUnitName}
                            </div>
                          </a>
                        );
                      })}
                      {activeProject.stripe.meteredPriceId && (
                        <a
                          href={`https://dashboard.stripe.com${stripeStatus?.livemode ? "" : "/test"}/prices/${activeProject.stripe.meteredPriceId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group rounded-xl border border-slate-800/80 bg-slate-950/60 p-3 transition hover:border-indigo-500/50"
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-slate-200">
                              Metered Overage
                            </span>
                            <span className="text-[10px] font-medium text-indigo-400 group-hover:text-indigo-300">
                              Stripe ↗
                            </span>
                          </div>
                          <div className="mt-1 truncate font-mono text-[11px] text-slate-300">
                            {activeProject.stripe.meteredPriceId}
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-500">
                            ${activeProject.creditPriceUsd.toFixed(4)} / credit
                          </div>
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                {/* Per-Customer Invoice Preview, Test Clock & Portal */}
                <div className="rounded-2xl border border-slate-800/90 rk-surface p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 className="text-sm font-semibold text-white">
                        Customer Billing Lifecycle & Test Clock
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-400">
                        Inspect live upcoming invoices, advance Stripe Test
                        Clocks by 30 days to finalize metered invoices, or open
                        the Stripe Customer Portal.
                      </p>
                    </div>
                  </div>

                  {projectCustomers.length === 0 ? (
                    <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
                      Complete a checkout at{" "}
                      <a
                        href={`/p/${activeProject.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono text-indigo-300 underline"
                      >
                        /p/{activeProject.slug}
                      </a>{" "}
                      to unlock live invoice previews & Test Clock time travel.
                    </div>
                  ) : (
                    <div className="mt-4 space-y-4">
                      <div className="flex flex-wrap items-center gap-3">
                        <select
                          value={selectedCustomer?.id || ""}
                          onChange={(e) => {
                            setSelectedCustomerId(e.target.value);
                            setPreviewData(null);
                          }}
                          className="rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                        >
                          {projectCustomers.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.externalUserId} ({c.email} · {c.region})
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          disabled={previewLoading || !selectedCustomer}
                          onClick={() =>
                            selectedCustomer &&
                            handleLoadInvoicePreview(selectedCustomer.id)
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                        >
                          {previewLoading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Activity className="h-3.5 w-3.5 text-indigo-400" />
                          )}
                          Upcoming Invoice Preview
                        </button>

                        <button
                          type="button"
                          disabled={clockBusy || !selectedCustomer}
                          onClick={() =>
                            selectedCustomer &&
                            handleAdvanceClock(selectedCustomer.id)
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50"
                        >
                          {clockBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <FastForward className="h-3.5 w-3.5" />
                          )}
                          Advance 30 Days (Test Clock)
                        </button>

                        <button
                          type="button"
                          disabled={portalBusy || !selectedCustomer}
                          onClick={() =>
                            selectedCustomer &&
                            handleOpenPortal(selectedCustomer.id)
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                        >
                          {portalBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <ExternalLink className="h-3.5 w-3.5" />
                          )}
                          Stripe Customer Portal
                        </button>
                      </div>

                      {billingMessage && (
                        <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-2.5 text-xs text-indigo-200">
                          {billingMessage}
                        </div>
                      )}

                      {selectedCustomer?.finalizedInvoice && (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs">
                          <div>
                            <span className="font-semibold text-emerald-300">
                              Latest Finalized Invoice:
                            </span>{" "}
                            <span className="font-mono text-white">
                              {selectedCustomer.finalizedInvoice.number ||
                                selectedCustomer.finalizedInvoice.id}
                            </span>{" "}
                            ·{" "}
                            <span className="text-slate-300">
                              {selectedCustomer.finalizedInvoice.currency}{" "}
                              {selectedCustomer.finalizedInvoice.total.toFixed(
                                2
                              )}{" "}
                              ({selectedCustomer.finalizedInvoice.status})
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            {selectedCustomer.finalizedInvoice
                              .hostedInvoiceUrl && (
                              <a
                                href={
                                  selectedCustomer.finalizedInvoice
                                    .hostedInvoiceUrl
                                }
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-medium text-emerald-300 underline"
                              >
                                Hosted Invoice ↗
                              </a>
                            )}
                            <a
                              href={
                                selectedCustomer.finalizedInvoice.dashboardUrl
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-medium text-indigo-300 underline"
                            >
                              Stripe Dashboard ↗
                            </a>
                          </div>
                        </div>
                      )}

                      {previewData && (
                        <div className="grid gap-4 md:grid-cols-2">
                          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                              Upcoming Invoice Preview
                            </div>
                            {previewData.invoicePreview ? (
                              <div className="mt-2 space-y-2 text-xs">
                                <div className="font-mono text-lg font-bold text-white">
                                  {previewData.invoicePreview.currency}{" "}
                                  {previewData.invoicePreview.amountDue.toFixed(
                                    2
                                  )}
                                </div>
                                {previewData.invoicePreview.lines.map(
                                  (line, i) => (
                                    <div
                                      key={i}
                                      className="flex justify-between text-slate-400"
                                    >
                                      <span className="truncate pr-2">
                                        {line.description || "Metered usage"}
                                      </span>
                                      <span className="font-mono text-slate-200">
                                        {line.amount.toFixed(2)}
                                      </span>
                                    </div>
                                  )
                                )}
                              </div>
                            ) : (
                              <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-400">
                                <ShieldAlert className="h-3.5 w-3.5" />
                                {previewData.previewNote ||
                                  "No active metered subscription preview yet."}
                              </div>
                            )}
                          </div>

                          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                              Stripe Credit Grant Balance
                            </div>
                            {previewData.creditBalance ? (
                              <div className="mt-2 font-mono text-lg font-bold text-emerald-300">
                                {previewData.creditBalance.currency}{" "}
                                {previewData.creditBalance.availableAmount.toFixed(
                                  2
                                )}{" "}
                                <span className="text-xs font-normal text-slate-400">
                                  available
                                </span>
                              </div>
                            ) : (
                              <div className="mt-2 text-xs text-slate-400">
                                No monetary credit grant balance returned.
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      <OnboardModal
        open={onboardOpen}
        onClose={() => setOnboardOpen(false)}
        onOnboarded={(project) => {
          setOnboardOpen(false);
          setActiveTab("overview");
          loadWorkspace(project.slug);
        }}
      />

      {adminModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-slate-800 bg-[#0d111d] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30">
                  <Lock className="h-3.5 w-3.5" />
                </div>
                <h3 className="text-sm font-semibold text-white">
                  Unlock Admin Session
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAdminModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAdminUnlock} className="space-y-4 p-5">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  RailKit Admin Token
                </label>
                <input
                  type="password"
                  value={adminTokenInput}
                  onChange={(e) => setAdminTokenInput(e.target.value)}
                  placeholder="Paste RAILKIT_ADMIN_TOKEN..."
                  autoFocus
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-xs text-white placeholder-slate-500 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                />
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Sets an HttpOnly session cookie to reveal project keys and enable admin billing controls.
                </p>
              </div>
              {adminAuthError && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {adminAuthError}
                </div>
              )}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAdminModalOpen(false)}
                  className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adminAuthBusy || !adminTokenInput.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-50"
                >
                  {adminAuthBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Unlock className="h-3.5 w-3.5" />
                  )}
                  Unlock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
