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
let notes: Row[] = [];
let credential: Row;
/** The rows of the other tables. */
let tables: Record<string, Row[]> = {};
/** What the database says to a chat row that has pictures. */
let refusal: Row | null = null;
/** Anthropic's open request: `finish` lets it answer, or call a tool, `givenUp` says that we ended it. */
let asked: { finish: (tool?: string, input?: Row, words?: string) => void; givenUp: Promise<void> } | null = null;

const said = (role: string) => chat.filter((m) => m.role === role).map((m) => m.content);

function anthropic(signal: AbortSignal): Response {
  const event = (e: Row) => new TextEncoder().encode(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
  let out!: ReadableStreamDefaultController;
  const body = new ReadableStream({ start: (controller) => void (out = controller) });
  out.enqueue(event({ type: "message_start", message: { usage: { input_tokens: 1, output_tokens: 1 } } }));
  out.enqueue(event({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }));
  asked = {
    finish(tool, input, words = "All done.") {
      if (tool) {
        for (const e of [{ type: "content_block_start", index: 1, content_block: { type: "tool_use", id: "n", name: tool, input: {} } }, { type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json: JSON.stringify(input) } }, { type: "message_delta", delta: { stop_reason: "tool_use" }, usage: { output_tokens: 9 } }, { type: "message_stop" }]) out.enqueue(event(e));
      } else for (const e of [{ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: words } }, { type: "content_block_stop", index: 0 }, { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 9 } }, { type: "message_stop" }]) out.enqueue(event(e));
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
  if (table === "coach_note" && init.method === "POST") return notes.push(JSON.parse(String(init.body))), Response.json(null, { status: 201 });
  if (table !== "chat_message") return Response.json(tables[table!] ?? []);
  if (init.method !== "POST") return Response.json([...chat].reverse().slice(0, Number(url.searchParams.get("limit"))));
  const rows = (JSON.parse(String(init.body)) as Row[]).map((r) => ({ id: randomUUID(), ...r }));
  if (refusal && rows.some((r) => "blocks" in r)) return Response.json(refusal, { status: 400 });
  chat.push(...rows);
  return Response.json(rows, { status: 201 });
}) as typeof fetch;
Object.assign(globalThis, { Deno: { env: { get: (name: string) => env[name] }, serve: (h: typeof handle) => (handle = h) } });
registerHooks({ resolve: (name, context, next) => next(name.replace(/^npm:(@[^@]+)@.*$/, "$1"), context) });
await import("../coach/index.ts");

/** Sends a message and leaves as soon as the coach is at work. */
async function sendAndLeave(message = "plan my week", before: Row[] = [], more: Row = {}) {
  chat = [...before];
  asked = null;
  credential = { provider: "anthropic", model: "x", base_url: "https://x.test", key_cipher: await encryptKey(await importSecret(env.LLM_KEY_SECRET), rowId(user, "anthropic"), "sk-ant-not-a-real-key") };
  const res = await handle(new Request("http://coach.test", { method: "POST", headers: { Authorization: "Bearer lifter" }, body: JSON.stringify({ message, replyTo: before.at(-1)?.id, ...more }) }));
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

// Bug: what the coach itself wrote, or its words in the quote of a reply, count as the lifter's and are remembered as a fact about them.
test("a note can hold the lifter's earlier and new words, not the coach's", { timeout: 10_000 }, async () => {
  const row = (role: string, content: string, minute: number) => ({ id: randomUUID(), role, content, interrupted: false, reply_to: null, created_at: `2026-11-26T10:0${minute}:00Z` });
  const body = await sendAndLeave("yes, a bit", [row("user", "It clicks when I squat", 1), row("assistant", "Is it your left knee?", 2)]);
  for (const note of ["left knee", "it clicks", "a bit"]) {
    const now = asked!;
    now.finish("save_note", { note });
    await until(() => asked !== now);
  }
  asked!.finish();
  await new Response(body).text();
  assert.deepEqual(notes.map((n) => n.note), ["It clicks", "a bit"]);
});

const trainedBench = {
  exercise: [{ id: "bench", name: "Bench press", short_name: "bench", accent: "blue", equipment: "barbell", primary_muscles: ["chest"], movement_pattern: null, is_compound: true }],
  workout_set: [50, 5].map((days) => ({ id: `s${days}`, exercise_id: "bench", weight: 100 - days, reps: 5, rpe: null, performed_at: new Date(Date.now() - days * 86_400_000).toISOString() })),
};
/** One turn in which the coach shows the bench trend; returns what was streamed. */
async function showBench() {
  tables = trainedBench;
  const body = await sendAndLeave("how is my bench?");
  const before = asked!;
  before.finish("show", { component: "lift_trend", exercise_id: "bench" });
  await until(() => asked !== before);
  asked!.finish();
  return await new Response(body).text();
}

// Bugs: the picture is streamed and not saved, so it is gone after a reload; or it is saved with another bubble.
test("a picture is streamed and saved with its bubble", { timeout: 10_000 }, async () => {
  const streamed = (await showBench()).split("\n\n").flatMap((l) => (l.startsWith("data: ") ? [JSON.parse(l.slice(6))] : [])).find((e) => e.type === "block");
  assert.equal(streamed.at, 0);
  const [row] = chat.filter((m) => m.role === "assistant");
  assert.deepEqual([row.content, row.blocks], ["All done.", [streamed.block]]);
  assert.equal(streamed.block.component, "lift_trend");
});

// Bugs: a model that never calls `show` leaves the lifter without a picture; the one code adds is not saved, or stands above
// the end of an answer that is on screen already and pushes it down; or a plan the planner worked on gets one too.
test("an answer without a picture gets one under its end, live and saved", { timeout: 10_000 }, async () => {
  tables = trainedBench;
  const turn = async (tool: string, input: Row) => {
    const body = await sendAndLeave("how is my bench going?");
    const before = asked!;
    before.finish(tool, input);
    await until(() => asked !== before);
    asked!.finish(undefined, undefined, "Up nicely.\n|||\nKeep going.");
    return (await new Response(body).text()).split("\n\n").flatMap((l) => (l.startsWith("data: ") ? [JSON.parse(l.slice(6))] : []));
  };
  const events = await turn("get_history", { exercise_id: "bench" });
  const block = events.find((e) => e.type === "block");
  assert.deepEqual([block.at, block.block.component, events.at(-1).type], [1, "lift_trend", "done"]);
  assert.deepEqual(chat.filter((m) => m.role === "assistant").map((m) => [m.content, m.blocks]), [["Up nicely.", null], ["Keep going.", [block.block]]]);
  assert.ok(!(await turn("plan_work", {})).some((e) => e.type === "block"));
});

// Bug: the function is out before the migration, or a limit is hit, and an answer that is paid for is lost with its picture.
test("the words are saved when the database refuses the picture", { timeout: 10_000 }, async () => {
  for (refusal of [{ code: "PGRST204", message: "no column blocks" }, { code: "23514", message: "chat_message_blocks_check" }]) {
    assert.match(await showBench(), /"type":"done"/);
    assert.deepEqual(chat.filter((m) => m.role === "assistant").map((m) => [m.content, "blocks" in m]), [["All done.", false]]);
  }
  refusal = null;
});

// Bugs: an interrupt loses the picture that was on screen; or a client can put anything into the saved chat.
test("an interrupted reply keeps the pictures that were seen", { timeout: 10_000 }, async () => {
  await showBench();
  const [{ blocks }] = chat.filter((m) => m.role === "assistant") as { blocks: Row[] }[];
  const before = [{ id: randomUUID(), role: "user", content: "bench?", interrupted: false, reply_to: null, created_at: "2026-11-26T10:00:00Z" }];
  const body = await sendAndLeave("nice", before, { partial: "Up.\n|||\nBy a lot", blocks: [{ at: 0, block: blocks[0] }, { at: 1, block: { ...blocks[0], points: "junk" } }] });
  await body.cancel();
  asked!.finish();
  assert.deepEqual(chat.filter((m) => m.role === "assistant").slice(0, 2).map((m) => [m.content, m.blocks]), [["Up.", blocks], ["By a lot", null]]);
});
