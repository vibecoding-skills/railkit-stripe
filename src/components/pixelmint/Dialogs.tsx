"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Check, Copy, Download, ImageOff, Sparkles, Zap } from "lucide-react";
import Modal from "./Modal";
import { downloadFilename, type GalleryItem, type PixelMintUser } from "./types";

const inputClass =
  "mt-1.5 block w-full rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 transition focus:border-orange-400/70 focus:outline-none focus:ring-2 focus:ring-orange-400/30";

export const primaryButton =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-pink-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-orange-500/20 transition hover:brightness-110 active:brightness-95 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#141416]";

export const secondaryButton =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-zinc-200 transition hover:bg-white/10 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400";

/* ---------------------------------------------------------------- Sign in */

export function SignInDialog({
  open,
  onClose,
  onSignIn,
  reason,
}: {
  open: boolean;
  onClose: () => void;
  onSignIn: (user: PixelMintUser) => void;
  reason?: string | null;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    const em = email.trim();
    if (!n) return setError("Please enter your name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return setError("Please enter a valid email address.");
    onSignIn({ name: n, email: em });
  };

  return (
    <Modal open={open} onClose={onClose} title="Sign in to PixelMint">
      <form onSubmit={submit} className="px-6 pb-6 pt-2" noValidate>
        <p className="text-sm text-zinc-400">
          {reason ?? "Save your creations and pick up where you left off."}
        </p>
        <div className="mt-5 space-y-4">
          <label className="block text-sm font-medium text-zinc-300">
            Name
            <input
              data-autofocus
              type="text"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
              placeholder="Alex Rivera"
            />
          </label>
          <label className="block text-sm font-medium text-zinc-300">
            Email
            <input
              type="email"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
              placeholder="alex@example.com"
            />
          </label>
        </div>
        <p role="alert" aria-live="assertive" className="mt-3 min-h-5 text-sm text-rose-400">
          {error}
        </p>
        <button type="submit" className={`${primaryButton} mt-2 w-full`}>
          Continue
        </button>
        <p className="mt-4 text-center text-xs text-zinc-500">
          By continuing you agree to PixelMint&apos;s Terms and Privacy Policy.
        </p>
      </form>
    </Modal>
  );
}

/* ---------------------------------------------------------- Out of credits */

export function OutOfCreditsDialog({
  open,
  onClose,
  onBuy,
  firstRun,
  revoked,
}: {
  open: boolean;
  onClose: () => void;
  onBuy: () => void;
  firstRun: boolean;
  revoked: boolean;
}) {
  const title = revoked
    ? "Your account needs attention"
    : firstRun
      ? "Get credits to start creating"
      : "You're out of credits";
  const body = revoked
    ? "Image generation is paused for this account. Please top up or contact support to continue."
    : firstRun
      ? "Pick a credit pack to bring your first idea to life. Credits never expire and work across every style."
      : "Top up to keep creating. Your prompt is saved, so you can pick up right where you left off.";

  return (
    <Modal open={open} onClose={onClose} title={title} hideTitle>
      <div className="px-6 pb-6 pt-8 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500/20 to-pink-500/20 ring-1 ring-orange-400/30">
          {firstRun ? (
            <Sparkles className="h-6 w-6 text-orange-300" aria-hidden />
          ) : (
            <Zap className="h-6 w-6 text-orange-300" aria-hidden />
          )}
        </div>
        <p className="mt-4 text-lg font-semibold tracking-tight" aria-hidden>
          {title}
        </p>
        <p className="mx-auto mt-2 max-w-sm text-sm text-zinc-400">{body}</p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row-reverse">
          <button type="button" data-autofocus onClick={onBuy} className={`${primaryButton} flex-1`}>
            <Zap className="h-4 w-4" aria-hidden />
            Buy credits
          </button>
          <button type="button" onClick={onClose} className={`${secondaryButton} flex-1`}>
            Not now
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- Lightbox */

export function Lightbox({ item, onClose }: { item: GalleryItem | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => setCopied(false), [item?.id]);

  const copyPrompt = async () => {
    if (!item) return;
    try {
      await navigator.clipboard.writeText(item.prompt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const download = () => {
    if (!item?.imageDataUrl) return;
    const a = document.createElement("a");
    a.href = item.imageDataUrl;
    a.download = downloadFilename(item.imageDataUrl, item.createdAt);
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <Modal open={!!item} onClose={onClose} title="Image details" hideTitle size="lg">
      {item && (
        <div className="grid max-h-[90vh] overflow-y-auto md:grid-cols-[1fr_300px]">
          <div className="flex items-center justify-center bg-black">
            {item.imageDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={item.imageDataUrl}
                alt={item.prompt}
                className="max-h-[70vh] w-full object-contain md:max-h-[85vh]"
              />
            ) : (
              <div className="flex aspect-square w-full flex-col items-center justify-center gap-2 text-zinc-500">
                <ImageOff className="h-8 w-8" aria-hidden />
                <span className="text-sm">No image was returned for this prompt.</span>
              </div>
            )}
          </div>
          <div className="flex flex-col gap-4 p-5">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Prompt</h3>
              <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-200">
                {item.prompt}
              </p>
            </div>
            {item.caption && (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Notes</h3>
                <p className="mt-1.5 whitespace-pre-wrap break-words text-sm text-zinc-400">{item.caption}</p>
              </div>
            )}
            <p className="text-xs text-zinc-500">
              {new Date(item.createdAt).toLocaleString(undefined, {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </p>
            <div className="mt-auto flex flex-col gap-2">
              <button
                type="button"
                onClick={download}
                disabled={!item.imageDataUrl}
                className={primaryButton}
              >
                <Download className="h-4 w-4" aria-hidden />
                Download
              </button>
              <button type="button" onClick={copyPrompt} className={secondaryButton}>
                {copied ? (
                  <Check className="h-4 w-4 text-emerald-400" aria-hidden />
                ) : (
                  <Copy className="h-4 w-4" aria-hidden />
                )}
                {copied ? "Copied" : "Copy prompt"}
              </button>
              <span className="sr-only" aria-live="polite">
                {copied ? "Prompt copied to clipboard" : ""}
              </span>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
