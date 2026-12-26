// Saves and tests a user's own LLM key. The key arrives once over HTTPS, is encrypted here and
// never returned; the apps see only the provider, model and last 4 characters (my_llm_keys).
// Nothing in this file logs a key, a request body or an upstream response body.

import { createClient } from "npm:@supabase/supabase-js@2";
import { claudeClient, testClaude } from "../_shared/claude.ts";
import { CLAUDE_BASE_URL, CLAUDE_COACH_MODEL, CLAUDE_PROVIDER } from "../_shared/core.js";
import { decryptKey, encryptKey, importSecret, rowId } from "../_shared/crypto.ts";
import { assertPublicUrl, UnsafeUrl } from "../_shared/hosts.ts";
import { chat, LlmError } from "../_shared/llm.ts";
import { usageRecorder } from "../_shared/usage.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const reply = (status: number, body: Record<string, unknown>) => Response.json(body, { status, headers: cors });

// Origins the operator allows beyond public https, e.g. the home server's Ollama.
const privateOrigins = (Deno.env.get("LLM_PRIVATE_ORIGINS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const checkUrl = (raw: string) => assertPublicUrl(raw, undefined, privateOrigins);

const PROVIDER = /^[a-z0-9_-]{1,32}$/;
const MAX_BODY = 8 * 1024;
// Saving or testing a key is rare, so a low limit costs real users nothing.
const LIMIT = { bucket: "llm-key", max: 10, seconds: 60 };

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" });

  const token = req.headers.get("Authorization")?.replace(/^Bearer /i, "");
  if (!token) return reply(401, { error: "not_signed_in" });
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return reply(401, { error: "not_signed_in" });
  const userId = data.user.id;

  const allowed = await admin.rpc("take_rate_token", { p_user: userId, p_bucket: LIMIT.bucket, p_limit: LIMIT.max, p_window_seconds: LIMIT.seconds });
  if (allowed.error) return reply(500, { error: "server_error" });
  if (!allowed.data) return reply(429, { error: "rate_limited" });

  const text = await req.text();
  if (text.length > MAX_BODY) return reply(413, { error: "too_large" });
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text);
  } catch {
    return reply(400, { error: "bad_json" });
  }
  const provider = body.provider;
  if (typeof provider !== "string" || !PROVIDER.test(provider)) return reply(400, { error: "bad_provider" });

  let secret: CryptoKey;
  try {
    secret = await importSecret(Deno.env.get("LLM_KEY_SECRET"));
  } catch {
    return reply(503, { error: "not_configured" });
  }

  if (body.action === "save") return await save(userId, provider, body, secret);
  if (body.action === "test") return await test(userId, provider, secret);
  return reply(400, { error: "bad_action" });
}

async function save(userId: string, provider: string, body: Record<string, unknown>, secret: CryptoKey): Promise<Response> {
  const { key } = body;
  // A Claude key only ever goes to Anthropic, for the models the coach uses, whatever was sent.
  const { model, base_url } = provider === CLAUDE_PROVIDER ? { model: CLAUDE_COACH_MODEL, base_url: CLAUDE_BASE_URL } : body;
  if (typeof key !== "string" || !/^\S{8,512}$/.test(key)) return reply(400, { error: "bad_key" });
  if (typeof model !== "string" || model.length < 1 || model.length > 100) return reply(400, { error: "bad_model" });
  if (typeof base_url !== "string") return reply(400, { error: "bad_base_url" });
  let baseUrl: string;
  try {
    baseUrl = await checkUrl(base_url);
  } catch (e) {
    if (e instanceof UnsafeUrl) return reply(400, { error: "bad_base_url", reason: e.message });
    return reply(502, { error: "dns_failed" });
  }

  const cipher = await encryptKey(secret, rowId(userId, provider), key);
  const last4 = key.slice(-4);
  const { error } = await admin.rpc("set_llm_key", { p_user: userId, p_provider: provider, p_base_url: baseUrl, p_model: model, p_cipher: cipher, p_last4: last4 });
  if (error) return reply(500, { error: "server_error" });
  return reply(200, { ok: true, last4 });
}

/** Sends a tiny chat with the stored key and model, to show that the key, URL and model all work. */
async function test(userId: string, provider: string, secret: CryptoKey): Promise<Response> {
  const { data, error } = await admin.from("llm_credential").select("base_url, model, key_cipher").eq("user_id", userId).eq("provider", provider).maybeSingle();
  if (error) return reply(500, { error: "server_error" });
  if (!data) return reply(404, { error: "no_key" });

  let key: string;
  try {
    key = await decryptKey(secret, rowId(userId, provider), data.key_cipher);
  } catch {
    return reply(500, { error: "cannot_decrypt" });
  }

  const signal = AbortSignal.timeout(60_000);
  if (provider === CLAUDE_PROVIDER) {
    const usage = usageRecorder(admin, userId);
    try {
      return reply(200, { ok: true, status: 200, reply: await testClaude({ client: await claudeClient(key), key, onUsage: usage.onUsage }, signal) });
    } catch (e) {
      return refused(e);
    } finally {
      await usage.stored();
    }
  }

  let baseUrl: string;
  try {
    baseUrl = await checkUrl(data.base_url);
  } catch {
    return reply(400, { error: "bad_base_url" });
  }

  try {
    const out = await chat({ baseUrl, key, model: data.model }, { messages: [{ role: "user", content: "Reply with the single word: ok" }], maxTokens: 256, signal });
    return reply(200, { ok: true, status: 200, reply: (out.text || out.reasoning).trim().slice(0, 80) });
  } catch (e) {
    return refused(e);
  }
}

/** Only the provider's status and its short, key-free message go back; never the body. */
const refused = (e: unknown) => reply(200, e instanceof LlmError && e.status ? { ok: false, status: e.status, detail: e.detail } : { ok: false, status: 0 });

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch {
    return reply(500, { error: "server_error" });
  }
});
