// The coach: one chat turn. Checks the lifter's JWT, loads their stored key, streams the model's
// answer as server-sent events and runs tools with the lifter's own JWT (so RLS applies).
// Nothing here logs a key, a message or a tool result.

import { createClient } from "npm:@supabase/supabase-js@2";
import { decryptKey, importSecret, rowId } from "../_shared/crypto.ts";
import { runCoach } from "../_shared/coachLoop.ts";
import { assertPublicUrl } from "../_shared/hosts.ts";
import { LlmError } from "../_shared/llm.ts";
import { coachSystemPrompt } from "../_shared/core.js";
import { coachTools, tools } from "./tools.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: Record<string, unknown>) => Response.json(body, { status, headers: cors });

const privateOrigins = (Deno.env.get("LLM_PRIVATE_ORIGINS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const LIMIT = { bucket: "coach", max: 20, seconds: 60 };
const MAX_BODY = 8 * 1024;
const MAX_MESSAGE = 2000;
const HISTORY = 20;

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
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message || message.length > MAX_MESSAGE) return reply(400, { error: "bad_message" });

  let secret: CryptoKey;
  try {
    secret = await importSecret(Deno.env.get("LLM_KEY_SECRET"));
  } catch {
    return reply(503, { error: "not_configured" });
  }

  // The lifter's own client: every query below runs as them.
  const db = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  let cred = admin.from("llm_credential").select("provider, base_url, model, key_cipher").eq("user_id", userId);
  if (typeof body.provider === "string") cred = cred.eq("provider", body.provider);
  const found = await cred.order("updated_at", { ascending: false }).limit(1).maybeSingle();
  if (found.error) return reply(500, { error: "server_error" });
  if (!found.data) return reply(409, { error: "no_key" });

  let key: string;
  let baseUrl: string;
  try {
    key = await decryptKey(secret, rowId(userId, found.data.provider), found.data.key_cipher);
    baseUrl = await assertPublicUrl(found.data.base_url, undefined, privateOrigins);
  } catch {
    return reply(500, { error: "cannot_use_key" });
  }

  const [profile, past] = await Promise.all([
    db.from("profile").select("tone").maybeSingle(),
    db.from("chat_message").select("role, content").order("created_at", { ascending: false }).limit(HISTORY),
  ]);
  const history = ((past.data ?? []) as { role: "user" | "assistant"; content: string }[]).reverse();
  const saved = await db.from("chat_message").insert({ role: "user", content: message });
  if (saved.error) return reply(500, { error: "server_error" });

  const tone = profile.data?.tone === "professional" ? "professional" : "buddy";
  const turn = runCoach(
    { baseUrl, key, model: found.data.model },
    {
      system: coachSystemPrompt(tone),
      history: [...history, { role: "user", content: message }],
      tools,
      runTool: coachTools(db),
      signal: AbortSignal.timeout(110_000),
    },
  );

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (o: Record<string, unknown>) => controller.enqueue(enc.encode(`data: ${JSON.stringify(o)}\n\n`));
      try {
        for await (const ev of turn) {
          if (ev.type === "done") {
            if (ev.text.trim()) await db.from("chat_message").insert({ role: "assistant", content: ev.text.slice(0, 20000), ask: ev.ask ?? null });
            send({ type: "done" });
          } else send(ev);
        }
      } catch (e) {
        // Only the provider's status and its short, key-free message go back.
        send({ type: "error", status: e instanceof LlmError ? e.status : 0, detail: e instanceof LlmError ? e.detail : undefined });
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { ...cors, "Content-Type": "text/event-stream", "Cache-Control": "no-store" } });
}

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch {
    return reply(500, { error: "server_error" });
  }
});
