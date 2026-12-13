import { NextResponse } from "next/server";
import { CORS_HEADERS, corsJson, extractApiKey } from "@/lib/cors";
import { getProjectByApiKey } from "@/lib/store";
import { findTool, listTools, ToolArgError, trustedOrigin, type ToolContext } from "@/lib/mcp/tools";

/**
 * Tokentill MCP server — Streamable HTTP transport, stateless JSON mode.
 * POST a JSON-RPC 2.0 message (or batch); responses come back as application/json.
 */

export const dynamic = "force-dynamic";

const SERVER_INFO = { name: "tokentill", version: "0.1.0" };
const DEFAULT_PROTOCOL = "2025-06-18";
const SUPPORTED_PROTOCOLS = ["2024-11-05", "2025-03-26", "2025-06-18", "2025-11-25"];
const MAX_BODY_BYTES = 256 * 1024;
const MAX_BATCH = 20;

const INSTRUCTIONS =
  "Tokentill bills a website's end users for AI usage with prepaid credits on Stripe. " +
  "Use get_website to see models, packs and plans; estimate_cost before a model call; " +
  "meter_usage after it (pass an idempotencyKey); get_balance to check a user's credits; " +
  "create_checkout_link when a user needs more credits. All tools act on the website the API key belongs to.";

type Id = string | number | null;
interface RpcRequest {
  jsonrpc?: unknown;
  id?: unknown;
  method?: unknown;
  params?: unknown;
}
type RpcResponse =
  | { jsonrpc: "2.0"; id: Id; result: unknown }
  | { jsonrpc: "2.0"; id: Id; error: { code: number; message: string; data?: unknown } };

function rpcError(id: Id, code: number, message: string, data?: unknown): RpcResponse {
  return { jsonrpc: "2.0", id, error: { code, message, ...(data !== undefined ? { data } : {}) } };
}

function validId(id: unknown): id is string | number {
  return typeof id === "string" || (typeof id === "number" && Number.isFinite(id));
}

async function handle(msg: unknown, req: Request): Promise<RpcResponse | null> {
  if (!msg || typeof msg !== "object" || Array.isArray(msg)) {
    return rpcError(null, -32600, "Invalid Request");
  }
  const m = msg as RpcRequest;
  const hasId = "id" in m && m.id !== undefined;
  const id: Id = validId(m.id) ? m.id : null;
  if (m.jsonrpc !== "2.0" || typeof m.method !== "string" || (hasId && !validId(m.id))) {
    return rpcError(id, -32600, "Invalid Request");
  }
  // Notifications (no id) and client responses get no reply.
  if (!hasId) return null;

  const params = (m.params ?? {}) as Record<string, unknown>;
  if (typeof params !== "object" || params === null || Array.isArray(params)) {
    return rpcError(id, -32602, "params must be an object");
  }

  try {
    switch (m.method) {
      case "initialize": {
        const asked = typeof params.protocolVersion === "string" ? params.protocolVersion : "";
        return {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: SUPPORTED_PROTOCOLS.includes(asked) ? asked : DEFAULT_PROTOCOL,
            capabilities: { tools: {} },
            serverInfo: SERVER_INFO,
            instructions: INSTRUCTIONS,
          },
        };
      }
      case "ping":
        return { jsonrpc: "2.0", id, result: {} };
      case "tools/list":
        return { jsonrpc: "2.0", id, result: { tools: listTools() } };
      case "tools/call": {
        const name = params.name;
        if (typeof name !== "string") return rpcError(id, -32602, "params.name is required");
        const tool = findTool(name);
        if (!tool) return rpcError(id, -32602, `Unknown tool: ${name}`);
        const args = params.arguments ?? {};
        if (typeof args !== "object" || args === null || Array.isArray(args)) {
          return rpcError(id, -32602, "params.arguments must be an object");
        }

        const apiKey = extractApiKey(req);
        if (!apiKey) {
          return rpcError(id, -32001, "Unauthorized: send Authorization: Bearer rk_proj_... (your website's secret key).");
        }
        const project = getProjectByApiKey(apiKey);
        if (!project) return rpcError(id, -32001, "Unauthorized: no Tokentill website matches this key.");

        const ctx: ToolContext = { project, apiKey, origin: trustedOrigin(req) };
        try {
          const result = await tool.run(args as Record<string, unknown>, ctx);
          return { jsonrpc: "2.0", id, result };
        } catch (err) {
          if (err instanceof ToolArgError) return rpcError(id, -32602, err.message);
          const message = err instanceof Error ? err.message : "Tool failed";
          return {
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text: JSON.stringify({ error: message }) }], isError: true },
          };
        }
      }
      default:
        return rpcError(id, -32601, `Method not found: ${m.method}`);
    }
  } catch {
    return rpcError(id, -32603, "Internal error");
  }
}

export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) {
    return corsJson(rpcError(null, -32600, "Request too large"), { status: 413 });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return corsJson(rpcError(null, -32700, "Parse error"), { status: 400 });
  }

  if (Array.isArray(body)) {
    if (body.length === 0 || body.length > MAX_BATCH) {
      return corsJson(rpcError(null, -32600, `Batch must have 1-${MAX_BATCH} messages`), { status: 400 });
    }
    const out: RpcResponse[] = [];
    for (const msg of body) {
      const r = await handle(msg, req);
      if (r) out.push(r);
    }
    return out.length ? corsJson(out) : new NextResponse(null, { status: 202, headers: CORS_HEADERS });
  }

  const res = await handle(body, req);
  if (!res) return new NextResponse(null, { status: 202, headers: CORS_HEADERS });
  return corsJson(res);
}

export async function GET() {
  return corsJson(
    {
      error: "method_not_allowed",
      message:
        "Tokentill's MCP endpoint is stateless and has no SSE stream. POST JSON-RPC messages here with Authorization: Bearer rk_proj_... See /docs/mcp.",
    },
    { status: 405, headers: { Allow: "POST, OPTIONS" } }
  );
}

export async function DELETE() {
  return corsJson({ error: "method_not_allowed", message: "No sessions to end." }, { status: 405, headers: { Allow: "POST, OPTIONS" } });
}

export async function OPTIONS() {
  // Browser-based MCP clients also send these headers.
  return new NextResponse(null, {
    status: 204,
    headers: {
      ...CORS_HEADERS,
      "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
      "Access-Control-Allow-Headers":
        "Content-Type, Authorization, x-api-key, Accept, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID",
    },
  });
}
