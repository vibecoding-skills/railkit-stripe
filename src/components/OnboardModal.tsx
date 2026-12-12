"use client";

import { useState } from "react";
import { Globe, Loader2, Sparkles, X, Check } from "lucide-react";
import { AI_MODELS, DEFAULT_MODEL_IDS } from "@/lib/models";
import type { Project } from "@/lib/types";

interface OnboardModalProps {
  open: boolean;
  onClose: () => void;
  onOnboarded: (project: Project) => void;
}

export default function OnboardModal({
  open,
  onClose,
  onOnboarded,
}: OnboardModalProps) {
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [nameOverride, setNameOverride] = useState("");
  const [creditUnitName, setCreditUnitName] = useState("");
  const [selectedModelIds, setSelectedModelIds] =
    useState<string[]>(DEFAULT_MODEL_IDS);
  const [targetMarginPercent, setTargetMarginPercent] = useState(75);
  const [geoPppDiscountPercent, setGeoPppDiscountPercent] = useState(40);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  function toggleModel(id: string) {
    setSelectedModelIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((m) => m !== id) : prev;
      }
      return [...prev, id];
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!websiteUrl.trim()) {
      setError("Enter a website URL (e.g. https://eqdoc.com).");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/projects/onboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          websiteUrl: websiteUrl.trim(),
          name: nameOverride.trim() || undefined,
          creditUnitName: creditUnitName.trim() || undefined,
          selectedModelIds,
          targetMarginPercent,
          geoPppDiscountPercent,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.project) {
        setError(data.error || "Failed to onboard website.");
        setSubmitting(false);
        return;
      }

      setWebsiteUrl("");
      setNameOverride("");
      setCreditUnitName("");
      setSubmitting(false);
      onOnboarded(data.project as Project);
    } catch {
      setError("Network error while provisioning Stripe resources.");
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl rounded-2xl border border-slate-800 bg-[#0b101b] shadow-2xl rk-animate-in">
        <div className="flex items-center justify-between border-b border-slate-800/80 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400">
              <Globe className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">
                Onboard Website
              </h2>
              <p className="text-xs text-slate-400">
                Scrape metadata, value AI tokens, and provision live Stripe
                billing.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 px-6 py-5">
          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300">
              Website URL <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              placeholder="https://your-ai-app.com"
              autoFocus
              className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-400">
                Display Name (optional override)
              </label>
              <input
                type="text"
                value={nameOverride}
                onChange={(e) => setNameOverride(e.target.value)}
                placeholder="Auto-detected from <title>"
                className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400">
                Credit Unit Name (optional)
              </label>
              <input
                type="text"
                value={creditUnitName}
                onChange={(e) => setCreditUnitName(e.target.value)}
                placeholder="AI Credits"
                className="mt-1.5 w-full rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-300">
                AI Models Used
              </label>
              <span className="text-[11px] text-slate-500">
                Real 2026 provider cost per 1M tokens
              </span>
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {AI_MODELS.map((model) => {
                const selected = selectedModelIds.includes(model.id);
                return (
                  <button
                    key={model.id}
                    type="button"
                    onClick={() => toggleModel(model.id)}
                    className={`flex items-start justify-between rounded-xl border px-3 py-2.5 text-left transition ${
                      selected
                        ? "border-indigo-500/60 bg-indigo-500/10 text-white"
                        : "border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700"
                    }`}
                  >
                    <div>
                      <div className="text-xs font-semibold">{model.name}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                        ${model.inputCostPer1MUsd.toFixed(2)} in · $
                        {model.outputCostPer1MUsd.toFixed(2)} out / 1M
                      </div>
                    </div>
                    <div
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        selected
                          ? "border-indigo-400 bg-indigo-500 text-white"
                          : "border-slate-700"
                      }`}
                    >
                      {selected && <Check className="h-3 w-3" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">
                  Target Gross Margin
                </span>
                <span className="font-mono font-semibold text-indigo-300">
                  {targetMarginPercent}%
                </span>
              </div>
              <input
                type="range"
                min={30}
                max={90}
                step={1}
                value={targetMarginPercent}
                onChange={(e) => setTargetMarginPercent(Number(e.target.value))}
                className="mt-2.5 w-full accent-indigo-500"
              />
              <div className="mt-1 flex justify-between text-[10px] text-slate-500">
                <span>30%</span>
                <span>75% SaaS std</span>
                <span>90%</span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">
                  India Geo-PPP Discount
                </span>
                <span className="font-mono font-semibold text-emerald-300">
                  {geoPppDiscountPercent}% off
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={60}
                step={5}
                value={geoPppDiscountPercent}
                onChange={(e) =>
                  setGeoPppDiscountPercent(Number(e.target.value))
                }
                className="mt-2.5 w-full accent-emerald-500"
              />
              <div className="mt-1 flex justify-between text-[10px] text-slate-500">
                <span>0%</span>
                <span>Auto-applied on INR</span>
                <span>60%</span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-800/80 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-xl px-4 py-2 text-xs font-medium text-slate-400 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Provisioning Stripe Meter & Prices...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Onboard Website & Provision Stripe
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
