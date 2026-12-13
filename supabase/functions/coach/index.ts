// The coach: one chat turn. Checks the lifter's JWT, loads their stored key, streams the model's
// answer as server-sent events and runs tools with the lifter's own JWT (so RLS applies).
// Nothing here logs a key, a message or a tool result.

import { createClient } from "npm:@supabase/supabase-js@2";
import { decryptKey, importSecret, rowId } from "../_shared/crypto.ts";
import { runCoach } from "../_shared/coachLoop.ts";
import { assertPublicUrl } from "../_shared/hosts.ts";
import { LlmError } from "../_shared/llm.ts";
import { coachSystemPrompt, modelHistory, splitBubbles, withQuote } from "../_shared/core.js";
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
const MAX_BODY = 16 * 1024;
const MAX_MESSAGE = 2000;
const MAX_REPLY = 20000;
const HISTORY = 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Row = { id: string; role: "user" | "assistant"; content: string; interrupted: boolean; reply_to: string | null; created_at: string };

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

  // The message the lifter replied to, loaded as them so only their own rows count.
  const quoteId = typeof body.replyTo === "string" && UUID.test(body.replyTo) ? body.replyTo : null;
  const [profile, past, quoted] = await Promise.all([
    db.from("profile").select("tone").maybeSingle(),
    db.from("chat_message").select("id, role, content, interrupted, reply_to, created_at").order("created_at", { ascending: false }).limit(HISTORY),
    quoteId ? db.from("chat_message").select("id, role, content").eq("id", quoteId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const earlier = ((past.data ?? []) as Row[]).reverse();
  const quote = (quoted.data as { id: string; role: "user" | "assistant"; content: string } | null) ?? null;

  // What the lifter saw of a reply they cut off. The cancelled request saves nothing, so it is saved
  // here, unless that request had already saved its whole reply (the chat then ends with the coach).
  const latest = earlier.at(-1);
  const partial = typeof body.partial === "string" && latest?.role === "user" ? splitBubbles(body.partial.slice(0, MAX_REPLY)) : [];

  // Created-at values only ever go up, so the chat keeps its order whatever the clocks say.
  let lastAt = latest ? Date.parse(latest.created_at) : 0;
  const next = () => new Date((lastAt = Math.max(Date.now(), lastAt + 1))).toISOString();
  const partialRows = partial.map((content, i) => ({
    role: "assistant" as const,
    content,
    interrupted: i === partial.length - 1,
    reply_to: i === 0 && latest?.reply_to ? latest.id : null,
    created_at: next(),
  }));
  const saved = await db
    .from("chat_message")
    // Every row names every column: a multi-row insert sends a missing key as null, not the default.
    .insert([...partialRows, { role: "user", content: message, interrupted: false, reply_to: quote?.id ?? null, created_at: next() }])
    .select("id, role");
  const messageId = (saved.data as { id: string; role: string }[] | null)?.find((r) => r.role === "user")?.id;
  if (saved.error || !messageId) return reply(500, { error: "server_error" });

  const tone = profile.data?.tone === "professional" ? "professional" : "buddy";
  const abort = new AbortController();
  const turn = runCoach(
    { baseUrl, key, model: found.data.model },
    {
      system: coachSystemPrompt(tone),
      history: [...modelHistory([...earlier, ...partialRows]), { role: "user", content: withQuote(message, quote) }],
      tools,
      runTool: coachTools(db, undefined, body.day),
      signal: AbortSignal.any([abort.signal, req.signal, AbortSignal.timeout(110_000)]),
    },
  );

  // The coach's reply is saved as one row per bubble, the question's options on the last one, the
  // first quoting the lifter's message when that one quoted something. If the lifter's message is no
  // longer the newest row, they interrupted and the next request has taken over: save nothing.
  // Returns false when the save failed.
  const saveReply = async (text: string, ask: unknown): Promise<boolean> => {
    const bubbles = splitBubbles(text.slice(0, MAX_REPLY));
    if (!bubbles.length) return true;
    const newest = await db.from("chat_message").select("id").order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (newest.error) return false;
    if (newest.data?.id !== messageId) return true;
    const { error } = await db.from("chat_message").insert(
      bubbles.map((content, i) => ({
        role: "assistant",
        content,
        ask: i === bubbles.length - 1 ? (ask ?? null) : null,
        reply_to: i === 0 && quote ? messageId : null,
        created_at: next(),
      })),
    );
    return !error;
  };

  const enc = new TextEncoder();
  let cancelled = false;
  const stream = new ReadableStream({
    async start(controller) {
      const send = (o: Record<string, unknown>) => {
        if (!cancelled) controller.enqueue(enc.encode(`data: ${JSON.stringify(o)}\n\n`));
      };
      try {
        for await (const ev of turn) {
          if (cancelled) break;
          if (ev.type === "done") {
            send((await saveReply(ev.text, ev.ask)) ? { type: "done" } : { type: "error", status: 500, detail: "server_error" });
          } else send(ev);
        }
      } catch (e) {
        // Only the provider's status and its short, key-free message go back.
        send({ type: "error", status: e instanceof LlmError ? e.status : 0, detail: e instanceof LlmError ? e.detail : undefined });
      }
      if (!cancelled) controller.close();
    },
    // The lifter interrupted: stop asking the model. Nothing is saved here; the next request carries
    // the part they saw.
    cancel() {
      cancelled = true;
      abort.abort();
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
