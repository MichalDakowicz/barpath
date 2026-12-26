import { createClient } from "npm:@supabase/supabase-js@2";
import { BadToolArgs } from "../_shared/core.js";
import { handleRpc, hashMcpToken, McpToolError, mintUserJwt, parseMcpToken, rpcError, rpcId } from "../_shared/mcp.ts";
import { coachTools } from "../coach/tools.ts";
import { planSpecs, planTools } from "./plans.ts";
import { mcpTools } from "./specs.ts";
import { badTokenLimit, tokenFinder } from "./tokens.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, mcp-protocol-version, mcp-session-id",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const origins = new Set(["https://barpath.dakowicz.xyz", "https://barpath-api.dakowicz.xyz", "https://claude.ai", "https://chatgpt.com"]);
const planNames = new Set(planSpecs.map((tool) => tool.name));
const MAX_BODY_BYTES = 256 * 1024;

const reply = (status: number, body: object | null, headers: Record<string, string> = {}) =>
  body === null ? new Response(null, { status, headers: { ...cors, ...headers } }) : Response.json(body, { status, headers: { ...cors, ...headers } });

const tooMany = (seconds: number) => reply(429, rpcError(null, -32029, "Too many requests"), { "Retry-After": String(seconds) });

const findToken = tokenFinder(async (hashes) => {
  // The timeout keeps one stuck query from holding up everyone behind it.
  const found = await admin.from("mcp_token").select("id, user_id, last_used_at, token_hash").in("token_hash", hashes).abortSignal(AbortSignal.timeout(5_000));
  if (found.error) throw found.error;
  return found.data;
});
const badToken = badTokenLimit();

class BodyTooLarge extends Error {}

async function readJson(req: Request): Promise<unknown> {
  if (Number(req.headers.get("Content-Length")) > MAX_BODY_BYTES) throw new BodyTooLarge();
  if (!req.body) throw new SyntaxError();
  const reader = req.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      bytes += chunk.value.byteLength;
      if (bytes > MAX_BODY_BYTES) throw new BodyTooLarge();
      text += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally {
    reader.releaseLock();
  }
}

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return reply(204, null);
  if (req.method !== "POST") return reply(405, rpcError(null, -32600, "Use POST"), { Allow: "POST" });
  const origin = req.headers.get("Origin");
  if (origin && !origins.has(origin)) return reply(403, rpcError(null, -32003, "Origin is not allowed"));
  const unauthorized = () => reply(401, rpcError(null, -32001, "A valid Barpath connector token is required"));
  const token = parseMcpToken(new URL(req.url), req.headers.get("Authorization"));
  if (!token) return unauthorized();

  const found = await findToken(await hashMcpToken(token));
  if (!found) {
    const wait = badToken();
    return wait ? tooMany(wait) : unauthorized();
  }
  const { id, user_id: userId, last_used_at: lastUsed } = found;

  const limit = await admin.rpc("take_rate_token", { p_user: userId, p_bucket: "mcp", p_limit: 60, p_window_seconds: 60 });
  if (limit.error) throw limit.error;
  if (!limit.data) return tooMany(60 - Math.floor(Date.now() / 1000) % 60);

  let body: unknown;
  try {
    body = await readJson(req);
  } catch (e) {
    return e instanceof BodyTooLarge
      ? reply(413, rpcError(null, -32600, "Request is too large"))
      : reply(400, rpcError(null, -32700, "Parse error"));
  }

  const now = Date.now();
  if (!lastUsed || Date.parse(lastUsed) <= now - 60_000) {
    const updated = await admin.from("mcp_token").update({ last_used_at: new Date(now).toISOString() }).eq("id", id)
      .or(`last_used_at.is.null,last_used_at.lte.${new Date(now - 60_000).toISOString()}`);
    if (updated.error) throw updated.error;
  }

  const secret = Deno.env.get("JWT_SECRET");
  if (!secret) return reply(503, rpcError(rpcId(body), -32603, "MCP is not configured"));
  const jwt = await mintUserJwt(userId, secret, now);
  const db = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  const runCoach = coachTools(db);
  const runPlan = planTools(db);
  const result = await handleRpc(body, mcpTools, async (name, args) => {
    try {
      return await (planNames.has(name) ? runPlan : runCoach)(name, args);
    } catch (e) {
      if (e instanceof BadToolArgs) throw new McpToolError(e.message);
      throw e;
    }
  }, req.headers.get("MCP-Protocol-Version"));

  return reply(result.status, result.body);
}

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch {
    return reply(500, rpcError(null, -32603, "Internal error"));
  }
});
