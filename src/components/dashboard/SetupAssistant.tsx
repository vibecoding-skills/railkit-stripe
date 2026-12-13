"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Loader2, Send, Sparkles, X } from "lucide-react";

type Msg = { role: "user" | "assistant"; content: string };

const INTRO = "Hi! I can help you add your website, connect your Stripe account and set up pricing.";
const SUGGESTIONS = ["Add my first website", "Connect my Stripe account", "How does pricing work?"];

/** Only same-site paths and http(s) URLs become links. */
function safeHref(url: string): string | null {
  const u = url.trim();
  if (u.startsWith("/") && !u.startsWith("//")) return u;
  if (/^https?:\/\//i.test(u)) return u;
  return null;
}

/** Inline markdown: **bold**, `code`, [text](url). Built as React nodes, so text is always escaped. */
function renderInline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*([^*]+)\*\*)|(`([^`]+)`)|(\[([^\]]+)\]\(([^)\s]+)\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const key = `${keyBase}-${i++}`;
    if (m[2] !== undefined) {
      out.push(
        <strong key={key} className="font-semibold text-zinc-900">
          {m[2]}
        </strong>
      );
    } else if (m[4] !== undefined) {
      out.push(
        <code key={key} className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-[12px] text-zinc-800 break-all">
          {m[4]}
        </code>
      );
    } else if (m[6] !== undefined) {
      const href = safeHref(m[7]);
      if (href) {
        const external = !href.startsWith("/");
        out.push(
          <a
            key={key}
            href={href}
            className="font-medium text-indigo-600 underline underline-offset-2 hover:text-indigo-700"
            {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          >
            {m[6]}
          </a>
        );
      } else {
        out.push(m[6]);
      }
    }
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flush = () => {
    if (!list) return;
    const k = `l${blocks.length}`;
    const items = list.items.map((it, j) => <li key={j}>{renderInline(it, `${k}-${j}`)}</li>);
    blocks.push(
      list.ordered ? (
        <ol key={k} className="list-decimal space-y-1 pl-5">
          {items}
        </ol>
      ) : (
        <ul key={k} className="list-disc space-y-1 pl-5">
          {items}
        </ul>
      )
    );
    list = null;
  };

  lines.forEach((line, idx) => {
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (bullet || numbered) {
      const ordered = !!numbered;
      if (list && list.ordered !== ordered) flush();
      if (!list) list = { ordered, items: [] };
      list.items.push((bullet ?? numbered)![1]);
      return;
    }
    flush();
    if (line.trim() === "") return;
    const heading = line.match(/^\s*#{1,6}\s+(.*)$/);
    blocks.push(
      <p key={`p${idx}`} className={heading ? "font-semibold text-zinc-900" : undefined}>
        {renderInline(heading ? heading[1] : line, `p${idx}`)}
      </p>
    );
  });
  flush();
  return <div className="space-y-2">{blocks}</div>;
}

export function SetupAssistant() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setTimeout(() => buttonRef.current?.focus(), 0);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  async function send(text: string) {
    const content = text.trim().slice(0, 2000);
    if (!content || loading) return;
    const next: Msg[] = [...messages, { role: "user", content }];
    setMessages(next);
    setInput("");
    setLoading(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next.slice(-12) }),
      });
      const data = (await res.json().catch(() => ({}))) as { reply?: string; error?: string };
      const reply =
        data.reply ||
        data.error ||
        "Something went wrong. Try again, or see the [docs](/docs).";
      setMessages((m) => [...m, { role: "assistant", content: reply }]);
    } catch {
      setMessages((m) => [
        ...m,
        { role: "assistant", content: "I couldn't connect. Check your network and try again." },
      ]);
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send(input);
    }
  }

  return (
    <>
      {!open && (
        <button
          ref={buttonRef}
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open setup assistant"
          aria-expanded={open}
          className="fixed bottom-4 right-4 z-40 inline-flex items-center gap-2 rounded-full bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-lg shadow-indigo-600/20 hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 sm:bottom-6 sm:right-6"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          Setup assistant
        </button>
      )}

      {open && (
        <section
          role="dialog"
          aria-label="Setup assistant"
          className="fixed inset-x-3 bottom-3 z-40 flex max-h-[min(600px,calc(100dvh-1.5rem))] flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xl sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-[380px]"
        >
          <header className="flex items-center justify-between border-b border-zinc-200 px-4 py-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
              <Sparkles className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              Setup assistant
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setTimeout(() => buttonRef.current?.focus(), 0);
              }}
              aria-label="Close setup assistant"
              className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </header>

          <div
            ref={listRef}
            className="min-h-[200px] flex-1 space-y-3 overflow-y-auto px-4 py-4 text-[13px] leading-relaxed"
            aria-live="polite"
          >
            <div className="max-w-[90%] rounded-xl rounded-tl-sm bg-zinc-100 px-3 py-2 text-zinc-700">
              {INTRO}
            </div>
            {messages.length === 0 && (
              <div className="flex flex-wrap gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => void send(s)}
                    className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
            {messages.map((m, i) =>
              m.role === "user" ? (
                <div key={i} className="flex justify-end">
                  <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-xl rounded-tr-sm bg-indigo-600 px-3 py-2 text-white">
                    {m.content}
                  </div>
                </div>
              ) : (
                <div key={i} className="max-w-[92%] break-words rounded-xl rounded-tl-sm bg-zinc-100 px-3 py-2 text-zinc-700">
                  <Markdown text={m.content} />
                </div>
              )
            )}
            {loading && (
              <div className="inline-flex items-center gap-2 rounded-xl bg-zinc-100 px-3 py-2 text-zinc-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Thinking…
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send(input);
            }}
            className="border-t border-zinc-200 p-3"
          >
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKeyDown}
                rows={2}
                maxLength={2000}
                placeholder="Ask about setup…"
                aria-label="Message the setup assistant"
                className="max-h-32 min-h-[40px] flex-1 resize-none rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label="Send message"
                className="inline-flex h-10 w-10 flex-none items-center justify-center rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-zinc-400">Never paste API keys here. Enter to send, Shift+Enter for a new line.</p>
          </form>
        </section>
      )}
    </>
  );
}
