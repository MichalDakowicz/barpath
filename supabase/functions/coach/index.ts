// The coach: one chat turn. Checks the lifter's JWT, loads their stored key, streams the model's
// answer as server-sent events and runs tools with the lifter's own JWT (so RLS applies).
// Nothing here logs a key, a message or a tool result.

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { CLAUDE_TURN_MS, claudeClient, runClaude } from "../_shared/claude.ts";
import { decryptKey, importSecret, rowId } from "../_shared/crypto.ts";
import { type CoachRun, type Placed, runCoach } from "../_shared/coachLoop.ts";
import { assertPublicUrl } from "../_shared/hosts.ts";
import { LlmError } from "../_shared/llm.ts";
import { mintUserJwt } from "../_shared/mcp.ts";
import { usageRecorder } from "../_shared/usage.ts";
import { blocksUnder, CLAUDE_PROVIDER, coachSystemPrompt, MAX_BLOCK_JSON, MAX_BLOCKS, modelHistory, readPlaced, splitBubbles, withQuote } from "../_shared/core.js";
import type { Block } from "./show.ts";
import { coachTools, healthOf, tools, validDay } from "./tools.ts";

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
const MAX_BODY = 16 * 1024 + MAX_BLOCKS * MAX_BLOCK_JSON;
const MAX_MESSAGE = 2000;
const MAX_REPLY = 20000;
const HISTORY = 30;
const TURN_MS = 110_000;
// A comment line, which clients skip. Without it a proxy drops a stream that is quiet for too long, and
// the runtime only notices on a write that the lifter is gone.
const KEEP_ALIVE_MS = 2_000;
const LEFT_CHECK_MS = 3_000;
/** How long a finished answer waits for the picture that goes with it. */
const MATCH_MS = 4_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Row = { id: string; role: "user" | "assistant"; content: string; interrupted: boolean; reply_to: string | null; created_at: string; blocks?: unknown };

/** Adds messages. When the database will not take the pictures under them, the words are saved without. */
async function addMessages<T extends { blocks: unknown }>(db: SupabaseClient, rows: T[]) {
  const add = (list: object[]) => db.from("chat_message").insert(list).select("id, role");
  const plain = () => add(rows.map(({ blocks: _blocks, ...row }) => row));
  if (!rows.some((r) => r.blocks)) return await plain();
  const saved = await add(rows);
  // A code comes from the database itself: it refused, so nothing is in it yet.
  return saved.error?.code ? await plain() : saved;
}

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

  let cred = admin.from("llm_credential").select("provider, base_url, model, key_cipher").eq("user_id", userId);
  if (typeof body.provider === "string") cred = cred.eq("provider", body.provider);
  const found = await cred.order("updated_at", { ascending: false }).limit(1).maybeSingle();
  if (found.error) return reply(500, { error: "server_error" });
  if (!found.data) return reply(409, { error: "no_key" });

  // For Claude the stored address and model do not count: the key only ever goes to Anthropic.
  const { provider, model } = found.data;
  const claude = provider === CLAUDE_PROVIDER;
  let key: string;
  let baseUrl = "";
  try {
    key = await decryptKey(secret, rowId(userId, provider), found.data.key_cipher);
    if (!claude) baseUrl = await assertPublicUrl(found.data.base_url, undefined, privateOrigins);
  } catch {
    return reply(500, { error: "cannot_use_key" });
  }

  // The lifter's own client: every query below runs as them. Their token can run out during a Claude
  // turn, and with it the answer, so that turn gets a token of its own.
  const jwtSecret = Deno.env.get("JWT_SECRET");
  const jwt = claude && jwtSecret ? await mintUserJwt(userId, jwtSecret, Date.now(), CLAUDE_TURN_MS / 1000 + 100) : token;
  const db = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });

  let client: Awaited<ReturnType<typeof claudeClient>> | undefined;
  if (claude) {
    // shortcut: turns started at the same moment all see the same total and can pass the limit together; reserve the cost up front if that ever matters
    const month = await db.rpc("my_llm_usage");
    if (month.error || !month.data) return reply(500, { error: "server_error" });
    if (month.data.cost_micros >= month.data.limit_micros) return reply(402, { error: "monthly_limit" });
    client = await claudeClient(key);
  }

  // The message the lifter replied to, loaded as them so only their own rows count.
  const quoteId = typeof body.replyTo === "string" && UUID.test(body.replyTo) ? body.replyTo : null;
  const [health, profile, past, quoted] = await Promise.all([
    healthOf(db),
    db.from("profile").select("tone").maybeSingle(),
    db.from("chat_message").select("*").order("created_at", { ascending: false }).limit(HISTORY),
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
  const seen: Placed[] = readPlaced(body.blocks);
  const under = (blocks: unknown[]) => (blocks.length ? blocks : null);
  const partialRows = partial.map((content, i) => ({
    role: "assistant" as const,
    content,
    interrupted: i === partial.length - 1,
    reply_to: i === 0 && latest?.reply_to ? latest.id : null,
    blocks: under(blocksUnder(seen, i)),
    created_at: next(),
  }));
  // Every row names every column: a multi-row insert sends a missing key as null, not the default.
  const saved = await addMessages(db, [...partialRows, { role: "user", content: message, interrupted: false, reply_to: quote?.id ?? null, blocks: null, created_at: next() }]);
  const messageId = (saved.data as { id: string; role: string }[] | null)?.find((r) => r.role === "user")?.id;
  if (saved.error || !messageId) return reply(500, { error: "server_error" });

  const tone = profile.data?.tone === "professional" ? "professional" : "buddy";
  const day = validDay(body.day) ? body.day : new Date().toISOString().slice(0, 10);
  const abort = new AbortController();
  const usage = usageRecorder(admin, userId);
  // Without the quote of a reply: that can be the coach's own words.
  const runTool = coachTools(db, undefined, body.day, claude, [message, ...earlier.filter((m) => m.role === "user").map((m) => m.content).reverse()], body.zone);
  const run: Pick<CoachRun, "history" | "runTool" | "signal"> = {
    history: [...modelHistory([...earlier, ...partialRows]), { role: "user", content: withQuote(message, quote) }],
    runTool,
    // A turn on Claude keeps its own time and outlives the connection; see cancel below.
    signal: claude ? abort.signal : AbortSignal.any([abort.signal, req.signal, AbortSignal.timeout(TURN_MS)]),
  };
  const start = (onPlannerTool: (name: string) => void) =>
    client
      ? runClaude({ client, key, onUsage: usage.onUsage }, { ...run, tone, day, stopSigns: health.signs, cleared: health.cleared, planRead: (name, args) => runTool(name, args, true), onPlannerTool })
      : runCoach({ baseUrl, key, model }, { ...run, system: coachSystemPrompt(tone, day, health.signs, health.cleared), tools });

  const newest = () => db.from("chat_message").select("id").order("created_at", { ascending: false }).limit(1).maybeSingle();

  // The coach's reply is saved as one row per bubble, the question's options on the last one, the
  // first quoting the lifter's message when that one quoted something, each with the pictures shown under
  // it. If the lifter's message is no longer the newest row, they interrupted and the next request has taken over: save nothing.
  // Returns false when the save failed.
  const saveReply = async (text: string, ask: unknown, shown: Placed[]): Promise<boolean> => {
    const bubbles = splitBubbles(text.slice(0, MAX_REPLY));
    if (!bubbles.length) return true;
    const last = await newest();
    if (last.error) return false;
    if (last.data?.id !== messageId) return true;
    const end = lastWithBlock(bubbles, ask);
    const { error } = await addMessages(
      db,
      bubbles.map((content, i) => ({
        role: "assistant",
        content,
        ask: i === bubbles.length - 1 ? (ask ?? null) : null,
        reply_to: i === 0 && quote ? messageId : null,
        blocks: i > end ? null : under(blocksUnder(shown, i, i === end)),
        created_at: next(),
      })),
    );
    return !error;
  };

  // The question comes last, with its answers right below it: a picture stands under the text before.
  const lastWithBlock = (bubbles: string[], ask: unknown) => Math.max(0, bubbles.length - (ask ? 2 : 1));

  const enc = new TextEncoder();
  let cancelled = false;
  let finished = false;
  const stream = new ReadableStream({
    start(controller) {
      const work = answer(controller);
      // Keeps the worker for a turn whose connection is gone.
      if (claude) (globalThis as { EdgeRuntime?: { waitUntil(work: Promise<unknown>): void } }).EdgeRuntime?.waitUntil(work);
      return work;
    },
    cancel() {
      cancelled = true;
      if (claude) void untilReplaced();
      // The lifter interrupted: stop asking the model. Nothing is saved here; the next request carries
      // the part they saw.
      else abort.abort();
    },
  });

  // A lifter who leaves a turn on Claude may have locked their phone or lost the network: the answer is
  // finished and saved for when they are back. Only a newer message (or a cleared chat) stops it.
  async function untilReplaced() {
    while (!finished) {
      const last = await newest();
      if (!last.error && last.data?.id !== messageId) return abort.abort();
      await new Promise((resolve) => setTimeout(resolve, LEFT_CHECK_MS));
    }
  }

  async function answer(controller: ReadableStreamDefaultController) {
    const send = (o: Record<string, unknown>) => {
      if (!cancelled) controller.enqueue(enc.encode(`data: ${JSON.stringify(o)}\n\n`));
    };
    const shown: Placed[] = [];
    let planning = false;
    const alive = claude ? setInterval(() => !cancelled && controller.enqueue(enc.encode(": keep-alive\n\n")), KEEP_ALIVE_MS) : undefined;
    try {
      for await (const ev of start((name) => send({ type: "tool", name }))) {
        if (cancelled && !claude) break;
        if (ev.type === "tool") planning ||= ev.name === "plan_work";
        if (ev.type === "block") shown.push({ at: ev.at, block: ev.block });
        if (ev.type === "done") {
          // Under the end of the answer, which is on screen by now: further up it would push the text down.
          if (!planning && !("failed" in ev)) {
            const late = new Promise<Block[]>((resolve) => setTimeout(resolve, MATCH_MS, []));
            for (const block of await Promise.race([runTool.matching(ev.text), late])) {
              const added = { at: lastWithBlock(splitBubbles(ev.text), ev.ask), block };
              shown.push(added);
              send({ type: "block", ...added });
            }
          }
          send((await saveReply(ev.text, ev.ask, shown)) ? { type: "done" } : { type: "error", status: 500, detail: "server_error" });
        } else send(ev);
      }
    } catch (e) {
      // Only the provider's status and its short, key-free message go back.
      send({ type: "error", status: e instanceof LlmError ? e.status : 0, detail: e instanceof LlmError ? e.detail : undefined });
    }
    finished = true;
    clearInterval(alive);
    await usage.stored();
    if (!cancelled) controller.close();
  }
  return new Response(stream, { headers: { ...cors, "Content-Type": "text/event-stream", "Cache-Control": "no-store" } });
}

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch {
    return reply(500, { error: "server_error" });
  }
});
