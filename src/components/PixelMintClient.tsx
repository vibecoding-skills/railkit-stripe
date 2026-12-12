"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Aperture,
  Check,
  ChevronDown,
  ChevronUp,
  Coins,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  ImageIcon,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Terminal,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import type { Project, ProjectCustomer } from "@/lib/types";

interface WorkspacePayload {
  projects: Project[];
  customers: ProjectCustomer[];
  isAdmin?: boolean;
  adminProtected?: boolean;
}

interface GeneratedItem {
  id: string;
  prompt: string;
  imageDataUrl: string | null;
  responseText: string;
  modelUsed: string;
  elapsedMs: number;
  createdAt: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
    imageOutputTokens: number;
    totalTokens: number;
  };
  billing: {
    providerCostUsd: number;
    billedUsd: number;
    marginUsd: number;
    marginPercent: number;
    creditsDeducted: number;
    remainingCredits: number;
    stripeMeterEventId: string | null;
    stripeNote?: string;
    latencyMs: number;
  };
  rawGeminiUsage: Record<string, unknown> | null;
  headers: Record<string, string>;
}

interface Blocked402State {
  message: string;
  latencyMs: number;
  topupUrl: string;
  headers: Record<string, string>;
}

const PROMPT_PRESETS = [
  {
    label: "Bengaluru Cyberpunk Stall",
    prompt: "Neon cyberpunk Bengaluru street food stall at night",
  },
  {
    label: "Luxury Perfume Bottle",
    prompt: "Minimalist luxury glass perfume bottle on volcanic rock",
  },
  {
    label: "3D Fintech Datacenter",
    prompt: "Isometric 3D fintech datacenter with glowing fiber cables",
  },
];

export default function PixelMintClient() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [customers, setCustomers] = useState<ProjectCustomer[]>([]);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [loadingWorkspace, setLoadingWorkspace] = useState(true);
  const [selectedSlug, setSelectedSlug] = useState<string>("");
  const [userId, setUserId] = useState<string>("creator_demo_1");
  const [connectionOpen, setConnectionOpen] = useState<boolean>(true);

  const [onboardingBusy, setOnboardingBusy] = useState(false);
  const [grantBusy, setGrantBusy] = useState<"grant" | "drain" | null>(null);
  const [notice, setNotice] = useState<{
    tone: "info" | "success" | "error";
    text: string;
  } | null>(null);

  const [prompt, setPrompt] = useState<string>(PROMPT_PRESETS[0].prompt);
  const [generating, setGenerating] = useState(false);
  const [gallery, setGallery] = useState<GeneratedItem[]>([]);
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [blockedModal, setBlockedModal] = useState<Blocked402State | null>(
    null
  );

  const loadProjects = useCallback(async (preferredSlug?: string) => {
    try {
      const res = await fetch("/api/projects", { cache: "no-store" });
      if (!res.ok) return;
      const payload = (await res.json()) as WorkspacePayload;
      const list = payload.projects ?? [];
      setProjects(list);
      setCustomers(payload.customers ?? []);
      setIsAdmin(Boolean(payload.isAdmin));

      setSelectedSlug((prev) => {
        if (preferredSlug && list.some((p) => p.slug === preferredSlug)) {
          return preferredSlug;
        }
        if (prev && list.some((p) => p.slug === prev)) {
          return prev;
        }
        const pixelmintProj = list.find(
          (p) =>
            p.slug.toLowerCase().includes("pixelmint") ||
            p.name.toLowerCase().includes("pixelmint")
        );
        return pixelmintProj?.slug ?? list[0]?.slug ?? "";
      });
    } finally {
      setLoadingWorkspace(false);
    }
  }, []);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const activeProject = useMemo(
    () => projects.find((p) => p.slug === selectedSlug) ?? projects[0] ?? null,
    [projects, selectedSlug]
  );

  const projectCustomers = useMemo(
    () =>
      activeProject
        ? customers.filter((c) => c.projectId === activeProject.id)
        : [],
    [customers, activeProject]
  );

  const activeCustomer = useMemo(() => {
    const clean = userId.trim();
    if (!clean) return null;
    return (
      projectCustomers.find((c) => c.externalUserId === clean) ?? null
    );
  }, [projectCustomers, userId]);

  const remainingCredits = useMemo(() => {
    if (!activeCustomer) return 0;
    return Math.max(
      0,
      activeCustomer.creditsGranted - activeCustomer.creditsUsed
    );
  }, [activeCustomer]);

  const activeItem = useMemo(
    () => gallery.find((item) => item.id === activeItemId) ?? gallery[0] ?? null,
    [gallery, activeItemId]
  );

  const checkoutUrl = activeProject
    ? `/p/${encodeURIComponent(activeProject.slug)}?user=${encodeURIComponent(
        userId.trim() || "creator_demo_1"
      )}`
    : "#";

  function copyValue(id: string, value: string) {
    navigator.clipboard.writeText(value);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  }

  async function handleAutoOnboard() {
    setOnboardingBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/projects/onboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          websiteUrl: "https://pixelmint.ai",
          name: "PixelMint Studio",
          description:
            "AI Image Generation Studio powered by Gemini 3.1 Flash-Lite Image & RailKit Billing.",
          targetMarginPercent: 75,
          selectedModelIds: [
            "gemini-3.1-flash-lite-image",
            "gemini-3.1-flash-lite",
          ],
          creditUnitName: "Pixel Credits",
          geoPppDiscountPercent: 40,
        }),
      });
      const payload = (await res.json()) as {
        project?: Project;
        error?: string;
      };
      if (!res.ok || !payload.project) {
        setNotice({
          tone: "error",
          text:
            payload.error ||
            "Could not auto-onboard pixelmint.ai to RailKit.",
        });
        return;
      }

      const newProject = payload.project;
      await loadProjects(newProject.slug);
      setNotice({
        tone: "success",
        text: `Onboarded ${newProject.name} on Stripe Sandbox (Meter: ${newProject.stripe.meterId}). Click "+500 Test Credits" to start generating!`,
      });
    } catch (err) {
      setNotice({
        tone: "error",
        text:
          err instanceof Error
            ? err.message
            : "Auto-onboard request failed.",
      });
    } finally {
      setOnboardingBusy(false);
    }
  }

  async function handleDemoGrant(action: "grant" | "drain") {
    if (!activeProject) return;
    const targetUser = userId.trim() || "creator_demo_1";
    setGrantBusy(action);
    setNotice(null);
    try {
      const res = await fetch("/api/customers/demo-grant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectSlug: activeProject.slug,
          externalUserId: targetUser,
          action,
          credits: 500,
        }),
      });
      const payload = (await res.json()) as {
        remainingCredits?: number;
        creditGrantId?: string | null;
        error?: string;
      };
      if (!res.ok) {
        setNotice({
          tone: "error",
          text: payload.error || "Failed to update balance.",
        });
        return;
      }

      setUserId(targetUser);
      await loadProjects(activeProject.slug);

      if (action === "grant") {
        setBlockedModal(null);
        setNotice({
          tone: "success",
          text: `Added +500 ${activeProject.creditUnitName} to ${targetUser} (Balance: ${Number(
            payload.remainingCredits ?? 500
          ).toLocaleString()})${
            payload.creditGrantId ? ` · Stripe Grant ${payload.creditGrantId}` : ""
          }`,
        });
      } else {
        setNotice({
          tone: "info",
          text: `Balance for ${targetUser} set to 0 ${activeProject.creditUnitName}. Click Generate Image to trigger a live HTTP 402 gate!`,
        });
      }
    } catch (err) {
      setNotice({
        tone: "error",
        text:
          err instanceof Error ? err.message : "Failed to update credits.",
      });
    } finally {
      setGrantBusy(null);
    }
  }

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProject) {
      setNotice({
        tone: "error",
        text: "Connect or auto-onboard a RailKit project first.",
      });
      return;
    }
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) return;

    const targetUser = userId.trim() || "creator_demo_1";
    setGenerating(true);
    setNotice(null);
    const startedAt = performance.now();

    try {
      const res = await fetch("/api/pixelmint/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          projectSlug: activeProject.slug,
          userId: targetUser,
          prompt: cleanPrompt,
        }),
      });

      const elapsedMs = Math.round(performance.now() - startedAt);
      const data = (await res.json()) as Record<string, unknown>;

      const respHeaders: Record<string, string> = {};
      res.headers.forEach((value, key) => {
        if (key.toLowerCase().startsWith("x-railkit-")) {
          respHeaders[key] = value;
        }
      });
      const bodyHeaders =
        data.headers && typeof data.headers === "object"
          ? (data.headers as Record<string, string>)
          : {};
      const mergedHeaders =
        Object.keys(bodyHeaders).length > 0 ? bodyHeaders : respHeaders;

      if (res.status === 402) {
        setBlockedModal({
          message:
            typeof data.message === "string"
              ? data.message
              : "Insufficient credits. Top up via Stripe Checkout to continue.",
          latencyMs:
            typeof data.latencyMs === "number" ? data.latencyMs : 1.2,
          topupUrl:
            typeof data.topupUrl === "string" ? data.topupUrl : checkoutUrl,
          headers: mergedHeaders,
        });
        await loadProjects(activeProject.slug);
        return;
      }

      if (!res.ok) {
        setNotice({
          tone: "error",
          text:
            typeof data.message === "string"
              ? data.message
              : typeof data.error === "string"
                ? data.error
                : `Gateway returned HTTP ${res.status}`,
        });
        return;
      }

      const usageObj = (data.usage ?? {}) as {
        inputTokens?: number;
        outputTokens?: number;
        imageOutputTokens?: number;
        totalTokens?: number;
      };
      const billingObj = (data.billing ?? {}) as {
        providerCostUsd?: number;
        billedUsd?: number;
        marginUsd?: number;
        marginPercent?: number;
        creditsDeducted?: number;
        remainingCredits?: number;
        stripeMeterEventId?: string | null;
        stripeNote?: string;
        latencyMs?: number;
      };

      const item: GeneratedItem = {
        id: `gen_${Date.now()}`,
        prompt: cleanPrompt,
        imageDataUrl:
          typeof data.imageDataUrl === "string" ? data.imageDataUrl : null,
        responseText:
          typeof data.responseText === "string" ? data.responseText : "",
        modelUsed:
          typeof data.modelUsed === "string"
            ? data.modelUsed
            : "gemini-3.1-flash-lite-image",
        elapsedMs,
        createdAt: new Date().toLocaleTimeString(),
        usage: {
          inputTokens: Number(usageObj.inputTokens ?? 0),
          outputTokens: Number(usageObj.outputTokens ?? 0),
          imageOutputTokens: Number(
            data.imageOutputTokens ?? usageObj.imageOutputTokens ?? 0
          ),
          totalTokens: Number(usageObj.totalTokens ?? 0),
        },
        billing: {
          providerCostUsd: Number(billingObj.providerCostUsd ?? 0),
          billedUsd: Number(billingObj.billedUsd ?? 0),
          marginUsd: Number(billingObj.marginUsd ?? 0),
          marginPercent: Number(billingObj.marginPercent ?? 75),
          creditsDeducted: Number(billingObj.creditsDeducted ?? 0),
          remainingCredits: Number(billingObj.remainingCredits ?? 0),
          stripeMeterEventId: billingObj.stripeMeterEventId ?? null,
          stripeNote: billingObj.stripeNote,
          latencyMs: Number(billingObj.latencyMs ?? 1.0),
        },
        rawGeminiUsage:
          data.rawGeminiUsage && typeof data.rawGeminiUsage === "object"
            ? (data.rawGeminiUsage as Record<string, unknown>)
            : null,
        headers: mergedHeaders,
      };

      setGallery((prev) => [item, ...prev]);
      setActiveItemId(item.id);
      await loadProjects(activeProject.slug);
    } catch (err) {
      setNotice({
        tone: "error",
        text:
          err instanceof Error ? err.message : "Image generation failed.",
      });
    } finally {
      setGenerating(false);
    }
  }

  function handleDownloadImage(item: GeneratedItem) {
    if (!item.imageDataUrl) return;
    const isJpeg =
      item.imageDataUrl.startsWith("data:image/jpeg") ||
      item.imageDataUrl.startsWith("data:image/jpg");
    const ext = isJpeg ? "jpg" : "png";
    const link = document.createElement("a");
    link.href = item.imageDataUrl;
    link.download = `pixelmint-${item.id}.${ext}`;
    link.click();
  }

  return (
    <div
      className="min-h-screen text-stone-100 selection:bg-fuchsia-500/30 selection:text-fuchsia-100"
      style={{
        backgroundColor: "#0a070f",
        backgroundImage:
          "radial-gradient(ellipse 75% 45% at 15% -10%, rgba(217, 70, 239, 0.16), transparent 60%), radial-gradient(ellipse 60% 45% at 88% -5%, rgba(245, 158, 11, 0.12), transparent 55%), radial-gradient(ellipse 50% 40% at 50% 105%, rgba(244, 63, 94, 0.08), transparent 60%)",
      }}
    >
      {/* Top Studio Navbar */}
      <header className="sticky top-0 z-30 border-b border-fuchsia-500/15 bg-[#0c0813]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500 via-rose-500 to-amber-400 text-white shadow-lg shadow-fuchsia-500/30">
              <Aperture className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-white">
                  PixelMint Studio
                </span>
                <span className="hidden items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300 sm:inline-flex">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Powered by RailKit Billing
                </span>
              </div>
              <p className="text-[11px] text-stone-400">
                Live AI Visual Studio · Gemini 3.1 Flash-Lite Image
              </p>
            </div>
          </div>

          {/* Right Credit Balance & Buy CTA */}
          <div className="flex items-center gap-2.5">
            <div
              className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold tabular-nums transition ${
                remainingCredits > 0
                  ? "border-amber-400/30 bg-amber-500/10 text-amber-200"
                  : "border-rose-500/40 bg-rose-500/15 text-rose-200"
              }`}
            >
              <Coins
                className={`h-3.5 w-3.5 ${
                  remainingCredits > 0 ? "text-amber-400" : "text-rose-400"
                }`}
              />
              <span>{remainingCredits.toLocaleString()}</span>
              <span className="text-[11px] font-normal text-stone-300">
                {activeProject?.creditUnitName ?? "Credits"}
              </span>
            </div>

            {activeProject ? (
              <a
                href={checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-fuchsia-500 via-rose-500 to-amber-500 px-4 py-1.5 text-xs font-semibold text-white shadow-md shadow-fuchsia-500/25 transition hover:brightness-110"
              >
                <CreditCard className="h-3.5 w-3.5" />
                Buy Credits (Stripe)
                <ExternalLink className="h-3 w-3 opacity-80" />
              </a>
            ) : (
              <button
                type="button"
                onClick={handleAutoOnboard}
                disabled={onboardingBusy}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-fuchsia-500 to-amber-500 px-4 py-1.5 text-xs font-semibold text-white shadow-md shadow-fuchsia-500/25 transition hover:brightness-110 disabled:opacity-60"
              >
                {onboardingBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                Connect RailKit
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* Collapsible RailKit Connection Bar */}
        <section className="mb-6 overflow-hidden rounded-2xl border border-stone-800/90 bg-[#120d1b]/90 shadow-xl shadow-black/40">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-fuchsia-500/15 px-2 py-0.5 font-semibold text-fuchsia-300 ring-1 ring-fuchsia-500/30">
                <Zap className="h-3 w-3" />
                RailKit Proxy
              </span>
              {loadingWorkspace ? (
                <span className="inline-flex items-center gap-1.5 text-stone-400">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Loading connected projects...
                </span>
              ) : activeProject ? (
                <>
                  <span className="font-medium text-stone-200">
                    {activeProject.name}
                  </span>
                  <span className="text-stone-600">·</span>
                  <span className="inline-flex items-center gap-1 rounded bg-stone-900/90 px-2 py-0.5 font-mono text-[11px] text-stone-300 ring-1 ring-stone-800">
                    <KeyRound className="h-3 w-3 text-amber-400" />
                    {activeProject.apiKeyMasked || "rk_proj_••••"}{" "}
                    <span className="font-sans text-[10px] text-stone-500">
                      (held server-side)
                    </span>
                  </span>
                  <span className="text-stone-600">·</span>
                  <span className="font-mono text-[11px] text-stone-400">
                    user:{" "}
                    <strong className="text-stone-200">
                      {userId.trim() || "creator_demo_1"}
                    </strong>
                  </span>
                </>
              ) : (
                <span className="text-amber-300">
                  No RailKit project connected yet
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => loadProjects(activeProject?.slug)}
                className="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-800 hover:text-white"
                title="Refresh projects & balances"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setConnectionOpen((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-800 bg-stone-900/70 px-2.5 py-1 text-[11px] font-medium text-stone-300 transition hover:border-stone-700 hover:text-white"
              >
                {connectionOpen ? "Hide Demo Controls" : "Connection & Demo Controls"}
                {connectionOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {connectionOpen && (
            <div className="border-t border-stone-800/80 bg-[#0e0a16]/90 px-4 py-3.5">
              <div className="grid gap-3 lg:grid-cols-12">
                {/* Project Selector + Auto-Onboard */}
                <div className="flex flex-col gap-1.5 lg:col-span-5">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    Connected RailKit Project
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={selectedSlug}
                      onChange={(e) => setSelectedSlug(e.target.value)}
                      disabled={projects.length === 0}
                      className="min-w-[180px] flex-1 rounded-lg border border-stone-800 bg-stone-950/90 px-3 py-2 text-xs text-stone-100 outline-none focus:border-fuchsia-500/60"
                    >
                      {projects.length === 0 ? (
                        <option value="">No onboarded projects</option>
                      ) : (
                        projects.map((p) => (
                          <option key={p.id} value={p.slug}>
                            {p.name} ({p.domain}) · {p.targetMarginPercent}% margin
                          </option>
                        ))
                      )}
                    </select>
                    <button
                      type="button"
                      onClick={handleAutoOnboard}
                      disabled={onboardingBusy}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-fuchsia-500/35 bg-fuchsia-500/15 px-3 py-2 text-xs font-semibold text-fuchsia-200 transition hover:bg-fuchsia-500/25 disabled:opacity-60"
                    >
                      {onboardingBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" />
                      )}
                      Auto-Onboard pixelmint.ai to RailKit
                    </button>
                  </div>
                </div>

                {/* User ID + Demo Balance Controls */}
                <div className="flex flex-col gap-1.5 lg:col-span-7">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    Active End-User & Demo Credit Controls
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={userId}
                      onChange={(e) => setUserId(e.target.value)}
                      placeholder="creator_demo_1"
                      className="w-40 rounded-lg border border-stone-800 bg-stone-950/90 px-3 py-2 font-mono text-xs text-stone-100 outline-none focus:border-amber-500/60"
                    />
                    {isAdmin ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleDemoGrant("grant")}
                          disabled={!activeProject || grantBusy !== null}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
                        >
                          {grantBusy === "grant" ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Coins className="h-3.5 w-3.5" />
                          )}
                          +500 Test Credits
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDemoGrant("drain")}
                          disabled={!activeProject || grantBusy !== null}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-50"
                        >
                          {grantBusy === "drain" ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <ShieldAlert className="h-3.5 w-3.5" />
                          )}
                          Set Balance to 0 (Test 402)
                        </button>
                      </>
                    ) : (
                      <a
                        href="/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200/90 transition hover:border-amber-400/40 hover:bg-amber-500/15"
                      >
                        <Lock className="h-3.5 w-3.5 text-amber-400" />
                        Admin Controls Locked — Unlock in RailKit
                      </a>
                    )}
                    {activeProject && (
                      <a
                        href={checkoutUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/20"
                      >
                        Buy Real Pack via Stripe Checkout
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              </div>

              {notice && (
                <div
                  className={`mt-3 flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                    notice.tone === "error"
                      ? "border-rose-500/35 bg-rose-500/10 text-rose-200"
                      : notice.tone === "success"
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                        : "border-amber-500/30 bg-amber-500/10 text-amber-200"
                  }`}
                >
                  <span>{notice.text}</span>
                  <button
                    type="button"
                    onClick={() => setNotice(null)}
                    className="ml-2 text-current opacity-70 hover:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Main Studio Workspace */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Column: Prompt Studio + Image Canvas */}
          <div className="space-y-6 lg:col-span-7">
            {/* Prompt Composer Card */}
            <form
              onSubmit={handleGenerate}
              className="rounded-2xl border border-fuchsia-500/20 bg-[#130e1d]/90 p-5 shadow-2xl shadow-black/50"
            >
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Wand2 className="h-4 w-4 text-fuchsia-400" />
                  <h1 className="text-sm font-semibold text-white">
                    Create a Visual
                  </h1>
                </div>
                <span className="rounded-full border border-stone-800 bg-stone-950/80 px-2.5 py-0.5 font-mono text-[11px] text-amber-300">
                  gemini-3.1-flash-lite-image
                </span>
              </div>

              <textarea
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe the image you want to generate..."
                className="w-full resize-none rounded-xl border border-stone-800 bg-[#0a0710] px-4 py-3 text-sm text-stone-100 placeholder-stone-500 outline-none transition focus:border-fuchsia-500/60 focus:ring-2 focus:ring-fuchsia-500/20"
              />

              {/* Creative Presets */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium text-stone-500">
                  Presets:
                </span>
                {PROMPT_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setPrompt(preset.prompt)}
                    className={`rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                      prompt === preset.prompt
                        ? "border-fuchsia-400/50 bg-fuchsia-500/20 text-fuchsia-100"
                        : "border-stone-800 bg-stone-900/70 text-stone-300 hover:border-stone-700 hover:text-white"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-[11px] text-stone-400">
                  Routed via{" "}
                  <code className="rounded bg-stone-900 px-1.5 py-0.5 font-mono text-fuchsia-300">
                    POST /api/pixelmint/generate
                  </code>{" "}
                  · Server-side RailKit key · Real tokens metered to Stripe
                </div>

                <button
                  type="submit"
                  disabled={generating || !activeProject || !prompt.trim()}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-500 via-rose-500 to-amber-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-fuchsia-500/30 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {generating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Generating via RailKit Proxy...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Generate Image (Live Gemini via RailKit Proxy)
                    </>
                  )}
                </button>
              </div>
            </form>

            {/* Studio Canvas / Gallery Card */}
            <div className="overflow-hidden rounded-2xl border border-stone-800/90 bg-[#120d1b]/90 shadow-2xl shadow-black/50">
              <div className="flex items-center justify-between border-b border-stone-800/80 px-5 py-3">
                <div className="flex items-center gap-2">
                  <ImageIcon className="h-4 w-4 text-amber-400" />
                  <span className="text-xs font-semibold uppercase tracking-wider text-stone-300">
                    Studio Canvas
                  </span>
                </div>
                {activeItem && (
                  <div className="flex items-center gap-2 text-[11px] text-stone-400">
                    <span className="font-mono text-stone-300">
                      {(activeItem.elapsedMs / 1000).toFixed(1)}s
                    </span>
                    {activeItem.imageDataUrl && (
                      <button
                        type="button"
                        onClick={() => handleDownloadImage(activeItem)}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1 text-[11px] font-medium text-stone-200 transition hover:border-fuchsia-500/50 hover:text-white"
                      >
                        <Download className="h-3 w-3" />
                        Download
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="p-5">
                {generating ? (
                  <div className="flex aspect-[4/3] flex-col items-center justify-center rounded-xl border border-fuchsia-500/25 bg-gradient-to-br from-fuchsia-950/30 via-[#0e0a16] to-amber-950/20 p-6 text-center">
                    <div className="relative flex h-14 w-14 items-center justify-center">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-fuchsia-500/30" />
                      <div className="relative flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-fuchsia-500 to-amber-500 text-white shadow-lg">
                        <Loader2 className="h-6 w-6 animate-spin" />
                      </div>
                    </div>
                    <p className="mt-4 text-sm font-semibold text-white">
                      Synthesizing image with Gemini 3.1 Flash-Lite Image...
                    </p>
                    <p className="mt-1 max-w-sm text-xs text-stone-400">
                      RailKit passed pre-flight balance check in &lt;5ms and is
                      waiting to intercept live multimodal{" "}
                      <code className="font-mono text-fuchsia-300">
                        usageMetadata
                      </code>{" "}
                      tokens.
                    </p>
                  </div>
                ) : activeItem && activeItem.imageDataUrl ? (
                  <div className="space-y-3">
                    <div className="overflow-hidden rounded-xl border border-stone-800 bg-black/60">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={activeItem.imageDataUrl}
                        alt={activeItem.prompt}
                        className="max-h-[480px] w-full object-contain"
                      />
                    </div>
                    <div className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-stone-800/80 bg-stone-950/60 px-3.5 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-stone-200">
                          &ldquo;{activeItem.prompt}&rdquo;
                        </div>
                        {activeItem.responseText && (
                          <p className="mt-1 text-[11px] text-stone-400">
                            {activeItem.responseText}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 rounded-md bg-fuchsia-500/15 px-2 py-0.5 font-mono text-[10px] text-fuchsia-300">
                        {activeItem.modelUsed}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex aspect-[4/3] flex-col items-center justify-center rounded-xl border border-dashed border-stone-800 bg-[#0c0813]/70 p-8 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-fuchsia-500/20 to-amber-500/20 text-fuchsia-300 ring-1 ring-fuchsia-500/30">
                      <Aperture className="h-6 w-6" />
                    </div>
                    <h2 className="mt-4 text-sm font-semibold text-white">
                      Ready to generate your first live AI image
                    </h2>
                    <p className="mt-1.5 max-w-md text-xs leading-relaxed text-stone-400">
                      Pick a creative preset above and click{" "}
                      <strong className="text-stone-200">Generate Image</strong>.
                      PixelMint sends the prompt through RailKit&apos;s live
                      Gemini proxy, intercepts exact{" "}
                      <code className="font-mono text-amber-300">IMAGE</code>{" "}
                      output tokens, deducts credits, and emits a Stripe Billing
                      Meter Event.
                    </p>
                  </div>
                )}

                {/* Session History Strip */}
                {gallery.length > 1 && (
                  <div className="mt-4 border-t border-stone-800/80 pt-3">
                    <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-stone-400">
                      <Layers className="h-3.5 w-3.5" />
                      Session Creations ({gallery.length})
                    </div>
                    <div className="flex gap-2.5 overflow-x-auto pb-1">
                      {gallery.map((item) => {
                        const isSelected = activeItem?.id === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setActiveItemId(item.id)}
                            className={`group relative h-16 w-20 shrink-0 overflow-hidden rounded-lg border transition ${
                              isSelected
                                ? "border-fuchsia-400 ring-2 ring-fuchsia-500/40"
                                : "border-stone-800 opacity-75 hover:opacity-100"
                            }`}
                            title={item.prompt}
                          >
                            {item.imageDataUrl ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={item.imageDataUrl}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center bg-stone-900 text-[10px] text-stone-500">
                                Image
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Live Intercepted Token & Stripe Billing Telemetry */}
          <div className="space-y-5 lg:col-span-5">
            <div className="rounded-2xl border border-stone-800/90 bg-[#120d1b]/95 p-5 shadow-2xl shadow-black/50">
              <div className="flex items-center justify-between border-b border-stone-800/80 pb-3.5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                    </span>
                    <h2 className="text-sm font-semibold text-white">
                      Live Intercepted Token & Stripe Billing
                    </h2>
                  </div>
                  <p className="mt-0.5 text-[11px] text-stone-400">
                    Real-time RailKit proxy settlement per image generation
                  </p>
                </div>
                {activeItem && (
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                    HTTP 200 · {activeItem.billing.latencyMs}ms gate
                  </span>
                )}
              </div>

              {activeItem ? (
                <div className="mt-4 space-y-4">
                  {/* Token Breakdown */}
                  <div>
                    <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      Intercepted Gemini Multimodal Tokens
                    </div>
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-3">
                        <div className="text-[10px] font-medium text-stone-400">
                          Prompt (TEXT)
                        </div>
                        <div className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
                          {activeItem.usage.inputTokens.toLocaleString()}
                        </div>
                      </div>
                      <div className="rounded-xl border border-fuchsia-500/30 bg-fuchsia-500/10 p-3">
                        <div className="text-[10px] font-medium text-fuchsia-300">
                          Output (IMAGE)
                        </div>
                        <div className="mt-1 font-mono text-lg font-bold tabular-nums text-fuchsia-200">
                          {(
                            activeItem.usage.imageOutputTokens ||
                            activeItem.usage.outputTokens
                          ).toLocaleString()}
                        </div>
                      </div>
                      <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-3">
                        <div className="text-[10px] font-medium text-stone-400">
                          Total Tokens
                        </div>
                        <div className="mt-1 font-mono text-lg font-bold tabular-nums text-amber-300">
                          {activeItem.usage.totalTokens.toLocaleString()}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Unit Economics: Provider Cost vs Billed vs Credits */}
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                        Unit Economics & Credit Settlement
                      </span>
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                        {activeItem.billing.marginPercent.toFixed(1)}% Gross Margin
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-3">
                        <div className="text-[11px] text-stone-400">
                          Provider Cost (COGS)
                        </div>
                        <div className="mt-1 font-mono text-base font-bold tabular-nums text-stone-200">
                          ${activeItem.billing.providerCostUsd.toFixed(4)}
                        </div>
                      </div>
                      <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3">
                        <div className="text-[11px] text-emerald-300">
                          Billed to User
                        </div>
                        <div className="mt-1 font-mono text-base font-bold tabular-nums text-emerald-200">
                          ${activeItem.billing.billedUsd.toFixed(4)}
                        </div>
                      </div>
                      <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3">
                        <div className="text-[11px] text-amber-300">
                          Credits Deducted
                        </div>
                        <div className="mt-1 font-mono text-base font-bold tabular-nums text-amber-200">
                          -{activeItem.billing.creditsDeducted.toLocaleString()}
                        </div>
                      </div>
                      <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-3">
                        <div className="text-[11px] text-stone-400">
                          Remaining Balance
                        </div>
                        <div className="mt-1 font-mono text-base font-bold tabular-nums text-white">
                          {activeItem.billing.remainingCredits.toLocaleString()}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Stripe Meter Event ID */}
                  <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/10 p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
                        Stripe Billing Meter Event
                      </span>
                      <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-[10px] font-medium text-indigo-200">
                        Stripe Sandbox
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <code className="truncate font-mono text-xs text-white">
                        {activeItem.billing.stripeMeterEventId ??
                          "local_only (grant credits to link Stripe customer)"}
                      </code>
                      {activeItem.billing.stripeMeterEventId && (
                        <button
                          type="button"
                          onClick={() =>
                            copyValue(
                              "meter",
                              activeItem.billing.stripeMeterEventId!
                            )
                          }
                          className="shrink-0 rounded p-1 text-indigo-300 hover:bg-indigo-500/20 hover:text-white"
                          title="Copy Stripe Meter Event ID"
                        >
                          {copiedId === "meter" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                    {activeItem.billing.stripeNote && (
                      <p className="mt-1 text-[11px] text-amber-300">
                        {activeItem.billing.stripeNote}
                      </p>
                    )}
                  </div>

                  {/* Expandable Raw Gemini usageMetadata & X-RailKit-* Headers Drawer */}
                  <div className="overflow-hidden rounded-xl border border-stone-800 bg-[#0a0710]">
                    <button
                      type="button"
                      onClick={() => setInspectOpen((v) => !v)}
                      className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-medium text-stone-300 transition hover:bg-stone-900/70 hover:text-white"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Terminal className="h-3.5 w-3.5 text-fuchsia-400" />
                        Inspect Raw Gemini{" "}
                        <code className="font-mono text-amber-300">
                          usageMetadata
                        </code>{" "}
                        &amp;{" "}
                        <code className="font-mono text-fuchsia-300">
                          X-RailKit-*
                        </code>{" "}
                        Headers
                      </span>
                      {inspectOpen ? (
                        <ChevronUp className="h-4 w-4 text-stone-500" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-stone-500" />
                      )}
                    </button>

                    {inspectOpen && (
                      <div className="space-y-3 border-t border-stone-800 p-3.5">
                        <div>
                          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                            Raw Gemini usageMetadata
                          </div>
                          <pre className="max-h-44 overflow-auto rounded-lg border border-stone-800/80 bg-black/70 p-2.5 font-mono text-[11px] leading-relaxed text-emerald-300">
                            {JSON.stringify(
                              activeItem.rawGeminiUsage ?? {},
                              null,
                              2
                            )}
                          </pre>
                        </div>

                        <div>
                          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                            X-RailKit-* Response Headers
                          </div>
                          <div className="space-y-1 rounded-lg border border-stone-800/80 bg-black/70 p-2.5 font-mono text-[11px]">
                            {Object.entries(activeItem.headers).map(
                              ([k, v]) => (
                                <div
                                  key={k}
                                  className="flex items-start justify-between gap-2"
                                >
                                  <span className="text-fuchsia-300">{k}:</span>
                                  <span className="truncate text-right text-stone-200">
                                    {v}
                                  </span>
                                </div>
                              )
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="mt-5 rounded-xl border border-dashed border-stone-800 bg-stone-950/50 p-6 text-center">
                  <Zap className="mx-auto h-6 w-6 text-fuchsia-400/70" />
                  <p className="mt-2.5 text-xs font-medium text-stone-300">
                    Waiting for live image generation
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-stone-500">
                    Once you generate an image, exact Gemini{" "}
                    <code className="font-mono text-stone-300">
                      promptTokenCount
                    </code>
                    ,{" "}
                    <code className="font-mono text-stone-300">
                      IMAGE candidatesTokenCount
                    </code>
                    , real COGS vs. margin, credits deducted, and the live
                    Stripe Meter Event ID will appear here.
                  </p>
                </div>
              )}
            </div>

            {/* Subtle Architecture Footnote */}
            <div className="rounded-2xl border border-stone-800/70 bg-[#100b18]/70 p-4 text-xs text-stone-400">
              <div className="font-semibold text-stone-200">
                How PixelMint integrates RailKit (Zero Billing Code)
              </div>
              <ol className="mt-2 list-decimal space-y-1 pl-4 text-[11px] leading-relaxed text-stone-400">
                <li>
                  Pre-flight check verifies{" "}
                  <strong className="text-stone-200">{userId || "user"}</strong>{" "}
                  balance in &lt;5ms (returns{" "}
                  <code className="font-mono text-rose-300">HTTP 402</code> if
                  0).
                </li>
                <li>
                  Proxy calls live{" "}
                  <code className="font-mono text-amber-300">
                    gemini-3.1-flash-lite-image
                  </code>{" "}
                  and intercepts real multimodal token counts.
                </li>
                <li>
                  RailKit computes COGS ($30/1M image output tokens), applies{" "}
                  {activeProject?.targetMarginPercent ?? 75}% margin, deducts
                  credits, and meters to Stripe Sandbox.
                </li>
              </ol>
            </div>
          </div>
        </div>
      </main>

      {/* HTTP 402 Payment Required Modal */}
      {blockedModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-rose-500/40 bg-[#140d1c] shadow-2xl shadow-rose-950/50">
            <div className="flex items-start justify-between border-b border-rose-500/20 bg-rose-500/10 px-5 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-rose-300">
                    HTTP 402 Payment Required
                  </div>
                  <h3 className="text-base font-bold text-white">
                    Out of {activeProject?.creditUnitName ?? "Credits"}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBlockedModal(null)}
                className="rounded-lg p-1 text-stone-400 hover:bg-stone-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <p className="text-xs leading-relaxed text-stone-300">
                {blockedModal.message}
              </p>

              <div className="rounded-xl border border-stone-800 bg-stone-950/80 p-3 font-mono text-[11px]">
                <div className="flex items-center justify-between text-stone-400">
                  <span>Pre-flight Gate Latency</span>
                  <span className="font-semibold text-emerald-300">
                    {blockedModal.latencyMs}ms (0 Gemini tokens burned)
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-stone-400">
                  <span>X-RailKit-Credits-Remaining</span>
                  <span className="font-semibold text-rose-300">0</span>
                </div>
              </div>

              <div className="flex flex-col gap-2.5">
                <a
                  href={blockedModal.topupUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-500 via-rose-500 to-amber-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-fuchsia-500/25 transition hover:brightness-110"
                >
                  <CreditCard className="h-4 w-4" />
                  Top Up via Stripe Checkout
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => handleDemoGrant("grant")}
                    disabled={grantBusy !== null}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    {grantBusy === "grant" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Coins className="h-3.5 w-3.5" />
                    )}
                    Or Grant +500 Test Credits (Instant Demo)
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
