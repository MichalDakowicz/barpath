import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { encryptKey, importSecret, rowId } from "./crypto.ts";

// The coach function itself, over a fake network that plays the database and Anthropic.

type Row = Record<string, unknown>;
const user = randomUUID();
const env: Record<string, string> = { SUPABASE_URL: "http://db.test", SUPABASE_SERVICE_ROLE_KEY: "service", SUPABASE_ANON_KEY: "anon", LLM_KEY_SECRET: Buffer.alloc(32, 1).toString("base64") };
let handle!: (req: Request) => Promise<Response>;
let chat: Row[] = [];
let credential: Row;
/** Anthropic's open request: `finish` lets it answer, `givenUp` says that we ended it. */
let asked: { finish: () => void; givenUp: Promise<void> } | null = null;

const said = (role: string) => chat.filter((m) => m.role === role).map((m) => m.content);

function anthropic(signal: AbortSignal): Response {
  const event = (e: Row) => new TextEncoder().encode(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
  let out!: ReadableStreamDefaultController;
  const body = new ReadableStream({ start: (controller) => void (out = controller) });
  out.enqueue(event({ type: "message_start", message: { usage: { input_tokens: 1, output_tokens: 1 } } }));
  out.enqueue(event({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }));
  asked = {
    finish() {
      for (const e of [{ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "All done." } }, { type: "content_block_stop", index: 0 }, { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 9 } }, { type: "message_stop" }]) out.enqueue(event(e));
      out.close();
    },
    givenUp: new Promise((resolve) => signal.addEventListener("abort", () => (out.error(signal.reason), resolve()))),
  };
  return new Response(body, { headers: { "content-type": "text/event-stream" } });
}

globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.origin === "https://api.anthropic.com") return anthropic(init.signal!);
  assert.equal(url.origin, "http://db.test");
  const table = url.pathname.split("/").at(-1);
  if (table === "user") return Response.json({ id: user });
  if (table === "take_rate_token") return Response.json(true);
  if (table === "my_llm_usage") return Response.json({ cost_micros: 0, limit_micros: 1 });
  if (table === "add_llm_usage") return new Response(null, { status: 204 });
  if (table === "llm_credential") return Response.json([credential]);
  if (table !== "chat_message") return Response.json([]);
  if (init.method !== "POST") return Response.json([...chat].reverse().slice(0, Number(url.searchParams.get("limit"))));
  const rows = (JSON.parse(String(init.body)) as Row[]).map((r) => ({ id: randomUUID(), ...r }));
  chat.push(...rows);
  return Response.json(rows, { status: 201 });
}) as typeof fetch;
Object.assign(globalThis, { Deno: { env: { get: (name: string) => env[name] }, serve: (h: typeof handle) => (handle = h) } });
registerHooks({ resolve: (name, context, next) => next(name.replace(/^npm:(@[^@]+)@.*$/, "$1"), context) });
await import("../coach/index.ts");

/** Sends a message and leaves as soon as the coach is at work. */
async function sendAndLeave() {
  chat = [];
  asked = null;
  credential = { provider: "anthropic", model: "x", base_url: "https://x.test", key_cipher: await encryptKey(await importSecret(env.LLM_KEY_SECRET), rowId(user, "anthropic"), "sk-ant-not-a-real-key") };
  const res = await handle(new Request("http://coach.test", { method: "POST", headers: { Authorization: "Bearer lifter" }, body: JSON.stringify({ message: "plan my week" }) }));
  assert.equal(res.status, 200);
  await until(() => asked !== null);
  return res.body!;
}
async function until(ok: () => boolean) {
  while (!ok()) await new Promise((resolve) => setTimeout(resolve, 5));
}

// Bug: a locked phone or a lost network counts as an interrupt, and an answer that is already paid for is thrown away.
test("a turn on Claude goes on and is saved after the connection is gone", { timeout: 10_000 }, async () => {
  const body = await sendAndLeave();
  await body.cancel();
  await new Promise((resolve) => setTimeout(resolve, 50)); // long enough for a wrong stop to arrive
  asked!.finish();
  await until(() => said("assistant").length > 0);
  assert.deepEqual(said("assistant"), ["All done."]);
});

// Bug: the turn goes on after a real interrupt, so two answers are paid for and the old one lands under the new message.
test("a newer message stops the turn that was left", { timeout: 10_000 }, async () => {
  const body = await sendAndLeave();
  chat.push({ id: randomUUID(), role: "user", content: "never mind" });
  await body.cancel();
  await asked!.givenUp;
  assert.deepEqual(said("assistant"), []);
});
