"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import Link from "next/link";
import { AlertCircle, ImageOff, LogOut, RotateCcw, Sparkles, Wand2, Zap } from "lucide-react";
import { siteSlug, useTokentill } from "./pixelmint/railkit";
import {
  Lightbox,
  OutOfCreditsDialog,
  SignInDialog,
  primaryButton,
} from "./pixelmint/Dialogs";
import {
  USER_STORAGE_KEY,
  readStoredGallery,
  readStoredUser,
  userIdFromEmail,
  writeStoredGallery,
  type GalleryItem,
  type GenerateError,
  type GenerateSuccess,
  type PixelMintUser,
} from "./pixelmint/types";

const INSPIRATION = [
  "A neon-lit ramen stall in the rain, cinematic, 35mm film",
  "Isometric cozy reading nook with plants and warm lamp light",
  "Portrait of a red fox in a knitted scarf, studio lighting",
  "Retro travel poster of a floating city above the clouds",
  "Macro photo of a dewdrop on a fern at sunrise",
];

const LOADING_STEPS = ["Reading your prompt", "Composing the scene", "Painting details", "Final touches"];

const MAX_PROMPT = 1000;

type OutOfCredits = { topupUrl?: string; revoked: boolean } | null;
type InlineError = { message: string; prompt: string } | null;

const SHIMMER_CSS = `
@keyframes pm-shimmer { 0% { transform: translateX(-100%); } 100% { transform: translateX(100%); } }
@keyframes pm-progress { 0% { width: 4%; } 30% { width: 45%; } 70% { width: 78%; } 100% { width: 94%; } }
@keyframes pm-fade-in { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
.pm-shimmer::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, transparent, rgba(255,255,255,0.06), transparent); animation: pm-shimmer 1.6s infinite; }
.pm-progress { animation: pm-progress 18s cubic-bezier(.2,.7,.3,1) forwards; }
.pm-fade-in { animation: pm-fade-in .35s ease-out both; }
@media (prefers-reduced-motion: reduce) {
  .pm-shimmer::after, .pm-progress, .pm-fade-in { animation: none; }
  .pm-progress { width: 60%; }
}
`;

function Logo() {
  return (
    <span className="flex items-center gap-2">
      <span
        aria-hidden
        className="grid h-8 w-8 grid-cols-2 gap-0.5 rounded-lg bg-gradient-to-br from-orange-500 to-pink-500 p-1.5 shadow-lg shadow-pink-500/20"
      >
        <span className="rounded-[2px] bg-white/95" />
        <span className="rounded-[2px] bg-white/40" />
        <span className="rounded-[2px] bg-white/40" />
        <span className="rounded-[2px] bg-white/95" />
      </span>
      <span className="text-[17px] font-semibold tracking-tight text-white">
        Pixel<span className="bg-gradient-to-r from-orange-400 to-pink-400 bg-clip-text text-transparent">Mint</span>
      </span>
    </span>
  );
}

function UserMenu({ user, onSignOut }: { user: PixelMintUser; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    ref.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const initial = (user.name.trim()[0] || user.email[0] || "?").toUpperCase();

  return (
    <div ref={ref} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${user.name}`}
        onClick={() => setOpen((v) => !v)}
        className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-zinc-700 to-zinc-800 text-sm font-semibold text-white ring-1 ring-white/10 transition hover:ring-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
      >
        {initial}
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Account"
          className="absolute right-0 top-11 z-40 w-60 overflow-hidden rounded-xl border border-white/10 bg-[#18181b] shadow-2xl shadow-black/60"
        >
          <div className="border-b border-white/5 px-4 py-3">
            <p className="truncate text-sm font-medium text-white">{user.name}</p>
            <p className="truncate text-xs text-zinc-500">{user.email}</p>
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onSignOut();
            }}
            className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-zinc-300 transition hover:bg-white/5 hover:text-white focus-visible:bg-white/5 focus-visible:outline-none"
          >
            <LogOut className="h-4 w-4" aria-hidden />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

function PendingTile({ prompt, elapsed }: { prompt: string; elapsed: number }) {
  const step = LOADING_STEPS[Math.min(LOADING_STEPS.length - 1, Math.floor(elapsed / 4))];
  return (
    <li
      aria-busy="true"
      aria-label="Generating image"
      className="pm-shimmer pm-fade-in relative aspect-square overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-zinc-900 via-zinc-900 to-orange-950/40"
    >
      <div
        aria-hidden
        className="absolute inset-0 opacity-60 [background:radial-gradient(circle_at_30%_20%,rgba(249,115,22,0.18),transparent_55%),radial-gradient(circle_at_80%_80%,rgba(236,72,153,0.16),transparent_50%)]"
      />
      <div className="absolute inset-x-0 bottom-0 p-4">
        <p className="line-clamp-2 text-sm text-zinc-300">{prompt}</p>
        <div className="mt-3 flex items-center justify-between text-xs text-zinc-500">
          <span className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 animate-pulse text-orange-400" aria-hidden />
            {step}…
          </span>
          <span className="tabular-nums">{elapsed}s</span>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/5">
          <div className="pm-progress h-full rounded-full bg-gradient-to-r from-orange-500 to-pink-500" />
        </div>
      </div>
    </li>
  );
}

export default function PixelMintClient() {
  const [hydrated, setHydrated] = useState(false);
  const [user, setUser] = useState<PixelMintUser | null>(null);
  const [signInOpen, setSignInOpen] = useState(false);
  const [signInReason, setSignInReason] = useState<string | null>(null);
  const [pendingAfterSignIn, setPendingAfterSignIn] = useState(false);

  const [prompt, setPrompt] = useState("");
  const [generating, setGenerating] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [lightbox, setLightbox] = useState<GalleryItem | null>(null);
  const [outOfCredits, setOutOfCredits] = useState<OutOfCredits>(null);
  const [error, setError] = useState<InlineError>(null);
  const [spent, setSpent] = useState<{ credits: number; key: number } | null>(null);
  const [status, setStatus] = useState("");

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const inFlight = useRef(false);

  const userId = user ? userIdFromEmail(user.email) : "";
  const railkitUser = user ? { id: userId, email: user.email } : null;
  const { balance, setBalance, openStore, refresh } = useTokentill(railkitUser);

  // Restore account + session gallery after mount (client-only storage).
  useEffect(() => {
    setUser(readStoredUser());
    setGallery(readStoredGallery());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (hydrated) writeStoredGallery(gallery);
  }, [gallery, hydrated]);

  // Elapsed timer while generating.
  useEffect(() => {
    if (!generating) return;
    setElapsed(0);
    const started = Date.now();
    const t = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 500);
    return () => window.clearInterval(t);
  }, [generating]);

  // Fade the "credits used" note.
  useEffect(() => {
    if (!spent) return;
    const t = window.setTimeout(() => setSpent(null), 4500);
    return () => window.clearTimeout(t);
  }, [spent]);

  /** Opens the credit store; waits briefly for the widget if it is still loading. */
  const buyCredits = useCallback(
    async (fallbackUrl?: string) => {
      setOutOfCredits(null);
      for (let i = 0; i < 15 && !window.Tokentill; i++) {
        await new Promise((r) => window.setTimeout(r, 200));
      }
      openStore(fallbackUrl);
    },
    [openStore]
  );

  const signIn = (next: PixelMintUser) => {
    try {
      window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable: stay signed in for this visit */
    }
    setUser(next);
    setSignInOpen(false);
    setStatus(`Signed in as ${next.name}`);
  };

  const signOut = () => {
    try {
      window.localStorage.removeItem(USER_STORAGE_KEY);
    } catch {
      /* ignore */
    }
    setUser(null);
    setBalance(null);
    setOutOfCredits(null);
    setError(null);
    setStatus("Signed out");
  };

  const generate = useCallback(
    async (text: string) => {
      const p = text.trim();
      if (!p || inFlight.current) return;
      if (!user) {
        setSignInReason("Sign in to start creating. It only takes a moment.");
        setPendingAfterSignIn(true);
        setSignInOpen(true);
        return;
      }

      inFlight.current = true;
      setGenerating(p);
      setError(null);
      setSpent(null);
      setStatus("Generating your image…");

      try {
        const res = await fetch("/api/pixelmint/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: userIdFromEmail(user.email), prompt: p, site: siteSlug() }),
        });
        let data: GenerateSuccess | GenerateError | null = null;
        try {
          data = (await res.json()) as GenerateSuccess | GenerateError;
        } catch {
          data = null;
        }

        if (res.ok && data && "ok" in data && data.ok) {
          const item: GalleryItem = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            prompt: p,
            imageDataUrl: data.imageDataUrl,
            caption: data.caption,
            createdAt: Date.now(),
          };
          setGallery((g) => [item, ...g]);
          setBalance(data.remainingCredits);
          setSpent({ credits: data.creditsUsed, key: Date.now() });
          setStatus(
            `Image ready. ${data.creditsUsed.toLocaleString()} credits used, ${data.remainingCredits.toLocaleString()} remaining.`
          );
          void refresh();
          return;
        }

        const err = (data ?? {}) as GenerateError;
        if (res.status === 402) {
          setBalance(0);
          setOutOfCredits({ topupUrl: err.topupUrl, revoked: err.error === "customer_revoked" });
          setStatus("You're out of credits.");
          return;
        }

        // Server messages can reference infrastructure details, so show
        // product-level copy instead.
        const message =
          err.error === "missing_prompt"
            ? "Please describe the image you want to create."
            : res.status === 429
              ? "You're creating fast! Give it a moment and try again."
              : res.status >= 500
                ? "Our image engine hit a snag. Please try again."
                : "We couldn't create that image right now. Please try again.";
        setError({ message, prompt: p });
        setStatus(`Generation failed: ${message}`);
      } catch {
        const message = "We couldn't reach PixelMint. Check your connection and try again.";
        setError({ message, prompt: p });
        setStatus(message);
      } finally {
        inFlight.current = false;
        setGenerating(null);
      }
    },
    [user, refresh, setBalance]
  );

  // Resume the generation that triggered sign-in.
  useEffect(() => {
    if (user && pendingAfterSignIn) {
      setPendingAfterSignIn(false);
      void generate(prompt);
    }
  }, [user, pendingAfterSignIn, generate, prompt]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void generate(prompt);
  };

  const onPromptKey = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void generate(prompt);
    }
  };

  const applyIdea = (text: string) => {
    setPrompt(text);
    textareaRef.current?.focus();
  };

  const hasWork = gallery.length > 0 || !!generating;
  const firstRun = gallery.length === 0;

  return (
    <div className="relative min-h-screen bg-[#0b0b0c] font-sans text-zinc-100 antialiased selection:bg-orange-500/30 selection:text-white">
      <style>{SHIMMER_CSS}</style>

      {/* Ambient backdrop */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[520px] [background:radial-gradient(ellipse_60%_60%_at_50%_-10%,rgba(249,115,22,0.16),transparent_70%),radial-gradient(ellipse_40%_40%_at_85%_10%,rgba(236,72,153,0.10),transparent_70%)]"
      />

      <a
        href="#pm-prompt"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:text-black"
      >
        Skip to prompt
      </a>

      <header className="sticky top-0 z-30 border-b border-white/5 bg-[#0b0b0c]/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link href="/pixelmint" aria-label="PixelMint home" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400">
            <Logo />
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            {hydrated && user && (
              <>
                <div
                  className="hidden items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-sm min-[420px]:flex"
                  aria-label="Credit balance"
                >
                  <Zap className="h-3.5 w-3.5 text-orange-400" aria-hidden />
                  <span className="tabular-nums font-medium text-white">
                    {balance === null ? "—" : balance.toLocaleString()}
                  </span>
                  <span className="text-zinc-500">credits</span>
                </div>
                <button
                  type="button"
                  onClick={() => void buyCredits()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-sm font-semibold text-black transition hover:bg-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0b0c]"
                >
                  <span className="min-[420px]:hidden tabular-nums">
                    {balance === null ? "" : `${balance.toLocaleString()} · `}
                  </span>
                  Buy credits
                </button>
                <UserMenu user={user} onSignOut={signOut} />
              </>
            )}
            {hydrated && !user && (
              <button
                type="button"
                onClick={() => {
                  setSignInReason(null);
                  setPendingAfterSignIn(false);
                  setSignInOpen(true);
                }}
                className="rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-black transition hover:bg-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0b0c]"
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-6xl px-4 pb-24 sm:px-6">
        {/* Hero + composer */}
        <section className={`mx-auto max-w-3xl text-center ${hasWork ? "pt-10" : "pt-16 sm:pt-24"}`}>
          {!hasWork && (
            <>
              <p className="mx-auto inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs font-medium text-zinc-400">
                <Sparkles className="h-3.5 w-3.5 text-orange-400" aria-hidden />
                AI image studio
              </p>
              <h1 className="mt-5 text-4xl font-semibold tracking-tight text-white sm:text-6xl">
                Imagine it.{" "}
                <span className="bg-gradient-to-r from-orange-400 via-rose-400 to-pink-400 bg-clip-text text-transparent">
                  Mint it.
                </span>
              </h1>
              <p className="mx-auto mt-4 max-w-xl text-base text-zinc-400 sm:text-lg">
                Describe any scene and PixelMint turns it into a high-quality image in seconds.
              </p>
            </>
          )}
          {hasWork && <h1 className="sr-only">PixelMint studio</h1>}

          <form onSubmit={onSubmit} className={hasWork ? "" : "mt-10"}>
            <div className="group rounded-2xl border border-white/10 bg-[#141416] p-2 text-left shadow-2xl shadow-black/40 transition focus-within:border-orange-400/50 focus-within:ring-4 focus-within:ring-orange-500/10">
              <label htmlFor="pm-prompt" className="sr-only">
                Describe the image you want to create
              </label>
              <textarea
                id="pm-prompt"
                ref={textareaRef}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value.slice(0, MAX_PROMPT))}
                onKeyDown={onPromptKey}
                rows={3}
                maxLength={MAX_PROMPT}
                placeholder="A lighthouse on a cliff at golden hour, painted in thick oil brushstrokes…"
                className="block w-full resize-none bg-transparent px-3 py-2.5 text-base text-zinc-100 placeholder:text-zinc-600 focus:outline-none sm:text-[15px]"
              />
              <div className="flex items-center justify-between gap-3 px-2 pb-1 pt-1">
                <span className="hidden text-xs text-zinc-600 sm:inline">
                  <kbd className="rounded border border-white/10 px-1 font-sans">⌘</kbd>{" "}
                  <kbd className="rounded border border-white/10 px-1 font-sans">Enter</kbd> to generate
                </span>
                <span className="text-xs tabular-nums text-zinc-600 sm:hidden">
                  {prompt.length}/{MAX_PROMPT}
                </span>
                <button
                  type="submit"
                  disabled={!prompt.trim() || !!generating}
                  aria-busy={!!generating}
                  className={`${primaryButton} min-w-[132px]`}
                >
                  {generating ? (
                    <>
                      <span
                        aria-hidden
                        className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
                      />
                      Creating…
                    </>
                  ) : (
                    <>
                      <Wand2 className="h-4 w-4" aria-hidden />
                      Generate
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>

          <div className="mt-4 flex flex-wrap justify-center gap-2" aria-label="Prompt ideas" role="group">
            {INSPIRATION.map((idea) => (
              <button
                key={idea}
                type="button"
                onClick={() => applyIdea(idea)}
                className="max-w-full truncate rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-zinc-400 transition hover:border-white/20 hover:bg-white/[0.06] hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
              >
                {idea}
              </button>
            ))}
          </div>

          {/* Inline status: credits used / errors */}
          <div className="mt-4 min-h-6">
            {spent && (
              <p key={spent.key} className="pm-fade-in text-sm text-zinc-500">
                <span className="font-medium text-orange-300">−{spent.credits.toLocaleString()} credits</span>
                {balance !== null && <> · {balance.toLocaleString()} left</>}
              </p>
            )}
            {error && (
              <div
                role="alert"
                className="pm-fade-in mx-auto flex max-w-xl flex-col items-center gap-3 rounded-xl border border-rose-500/20 bg-rose-500/[0.07] px-4 py-3 text-left text-sm text-rose-200 sm:flex-row"
              >
                <AlertCircle className="h-4 w-4 flex-none text-rose-400" aria-hidden />
                <span className="flex-1">{error.message}</span>
                <button
                  type="button"
                  onClick={() => void generate(error.prompt)}
                  className="inline-flex flex-none items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                  Retry
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Gallery */}
        <section aria-labelledby="pm-gallery-title" className="mt-10">
          {hasWork ? (
            <>
              <div className="mb-4 flex items-baseline justify-between">
                <h2 id="pm-gallery-title" className="text-sm font-semibold uppercase tracking-wider text-zinc-500">
                  Your creations
                </h2>
                <span className="text-xs text-zinc-600">{gallery.length} this session</span>
              </div>
              <ul className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-3">
                {generating && <PendingTile prompt={generating} elapsed={elapsed} />}
                {gallery.map((item) => (
                  <li key={item.id} className="pm-fade-in">
                    <button
                      type="button"
                      onClick={() => setLightbox(item)}
                      className="group relative block aspect-square w-full overflow-hidden rounded-2xl border border-white/10 bg-zinc-900 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                      aria-label={`Open image: ${item.prompt}`}
                    >
                      {item.imageDataUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.imageDataUrl}
                          alt=""
                          className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <span className="flex h-full w-full flex-col items-center justify-center gap-2 text-zinc-600">
                          <ImageOff className="h-7 w-7" aria-hidden />
                          <span className="text-xs">No image returned</span>
                        </span>
                      )}
                      <span className="pointer-events-none absolute inset-x-0 bottom-0 translate-y-1 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-4 opacity-0 transition group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100">
                        <span className="line-clamp-2 text-sm text-white">{item.prompt}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <h2 id="pm-gallery-title" className="sr-only">
                Your creations
              </h2>
              <div className="grid grid-cols-1 gap-3 text-left sm:grid-cols-3">
                {[
                  { t: "Any style", d: "Photoreal, illustration, 3D, poster art — just describe it." },
                  { t: "Seconds, not hours", d: "Most images are ready in under 20 seconds." },
                  { t: "Yours to keep", d: "Download full-resolution files for your projects." },
                ].map((f) => (
                  <div key={f.t} className="rounded-2xl border border-white/5 bg-white/[0.02] p-5">
                    <p className="text-sm font-semibold text-zinc-200">{f.t}</p>
                    <p className="mt-1 text-sm text-zinc-500">{f.d}</p>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </main>

      <footer className="border-t border-white/5 py-8 text-center text-xs text-zinc-600">
        © {new Date().getFullYear()} PixelMint · Terms · Privacy
      </footer>

      {/* Screen-reader status announcements */}
      <p className="sr-only" role="status" aria-live="polite">
        {status}
      </p>

      <SignInDialog
        open={signInOpen}
        onClose={() => {
          setSignInOpen(false);
          setPendingAfterSignIn(false);
        }}
        onSignIn={signIn}
        reason={signInReason}
      />
      <OutOfCreditsDialog
        open={!!outOfCredits}
        onClose={() => setOutOfCredits(null)}
        onBuy={() => void buyCredits(outOfCredits?.topupUrl)}
        firstRun={firstRun}
        revoked={!!outOfCredits?.revoked}
      />
      <Lightbox item={lightbox} onClose={() => setLightbox(null)} />
    </div>
  );
}
