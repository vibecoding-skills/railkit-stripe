import { NextResponse } from "next/server";
import { getViewer } from "@/lib/auth";
import { rateLimit } from "@/lib/rateLimit";
import { listProjectsForOwner } from "@/lib/store";
import { ASSISTANT_FALLBACK_REPLY, ASSISTANT_SYSTEM_PROMPT } from "@/lib/assistantKnowledge";

export const dynamic = "force-dynamic";

const MODEL = "gemini-3.1-flash-lite";
const MAX_MESSAGES = 12;
const MAX_CHARS = 2000;

type ChatMessage = { role: "user" | "assistant"; content: string };

/** Strip anything that looks like a Stripe/Tokentill key before it leaves the server. */
function redactSecrets(text: string): string {
  return text
    .replace(/\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{6,}/g, "[redacted key]")
    .replace(/\brk_proj_[A-Za-z0-9_-]{6,}/g, "[redacted key]")
    .replace(/\bwhsec_[A-Za-z0-9]{6,}/g, "[redacted secret]")
    .replace(/\b(?:sk|rk|pk)_[A-Za-z0-9_]{12,}/g, "[redacted key]")
    .replace(/\bAIza[0-9A-Za-z_-]{20,}/g, "[redacted key]");
}

function fallback() {
  return NextResponse.json({ reply: ASSISTANT_FALLBACK_REPLY, fallback: true });
}

export async function POST(req: Request) {
  const viewer = getViewer(req);
  if (!viewer) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });

  const wait = rateLimit(`assistant:${viewer.user.id}`, 30, 10 * 60 * 1000);
  if (wait > 0) {
    return NextResponse.json(
      { error: `Too many questions. Try again in ${Math.ceil(wait / 60)} min.` },
      { status: 429, headers: { "Retry-After": String(wait) } }
    );
  }

  const body = (await req.json().catch(() => null)) as { messages?: unknown } | null;
  const raw = Array.isArray(body?.messages) ? body!.messages : [];
  const messages: ChatMessage[] = raw
    .filter(
      (m): m is ChatMessage =>
        !!m &&
        typeof m === "object" &&
        ((m as ChatMessage).role === "user" || (m as ChatMessage).role === "assistant") &&
        typeof (m as ChatMessage).content === "string" &&
        (m as ChatMessage).content.trim().length > 0
    )
    .slice(-MAX_MESSAGES)
    .map((m) => ({ role: m.role, content: redactSecrets(m.content.slice(0, MAX_CHARS)) }));

  if (messages.length === 0 || messages[messages.length - 1].role !== "user") {
    return NextResponse.json({ error: "Send a question." }, { status: 400 });
  }

  // Safe summary of the viewer's own websites. Never keys or connection internals.
  let sitesContext = "The owner has no websites yet. Suggest starting at /dashboard/new.";
  try {
    const projects = listProjectsForOwner(viewer.kind === "operator" ? null : viewer.user.id);
    if (projects.length > 0) {
      const lines = projects.slice(0, 20).map((p) => {
        const inst = p.installation;
        const installed = inst?.verifiedAt || inst?.lastSeenAt || inst?.lastApiCallAt ? "detected" : "not detected yet";
        return `- ${p.name} (slug: ${p.slug}, page: /dashboard/sites/${p.slug}) · Stripe: ${
          p.stripeConnection ? "own Stripe account" : "Tokentill test account"
        } · install: ${installed} · monthly plans: ${p.plans?.length ?? 0} · trial credits: ${p.trialCredits ?? 0}`;
      });
      sitesContext = `The owner's websites:\n${lines.join("\n")}`;
    }
  } catch {
    // context is optional
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return fallback();

  const payload = {
    systemInstruction: {
      parts: [{ text: `${ASSISTANT_SYSTEM_PROMPT}\n\nCONTEXT ABOUT THIS OWNER\n${sitesContext}` }],
    },
    contents: messages.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    })),
    generationConfig: { temperature: 0.3, maxOutputTokens: 800 },
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      MODEL
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok) return fallback();
    const data = (await res.json().catch(() => ({}))) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const reply = (data.candidates?.[0]?.content?.parts ?? [])
      .map((p) => (typeof p?.text === "string" ? p.text : ""))
      .join("")
      .trim();
    if (!reply) return fallback();
    return NextResponse.json({ reply: redactSecrets(reply) });
  } catch {
    return fallback();
  } finally {
    clearTimeout(timer);
  }
}
