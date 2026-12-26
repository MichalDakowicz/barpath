import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import Anthropic from "@anthropic-ai/sdk";
import { claudeOptions, type ClaudeEvent, type ClaudeRun, runClaude, type Tokens } from "./claude.ts";
import { BREAK } from "./coachLoop.ts";
import { LlmError } from "./llm.ts";
import { usageRecorder } from "./usage.ts";

const KEY = "sk-ant-not-a-real-key";

interface Sent {
  url: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
}
type Ev = { type: string; [k: string]: unknown };

/** An answer as the Messages API streams it: each block opened, filled piece by piece, closed. */
function answer(stop: string, ...content: ({ thinking: string; signature: string } | { text: string } | { tool: string; id: string; json: string })[]): Ev[] {
  const events: Ev[] = [{ type: "message_start", message: { id: "msg", type: "message", role: "assistant", content: [], usage: { input_tokens: 10, cache_creation_input_tokens: 20, cache_read_input_tokens: 30, output_tokens: 1 } } }];
  const halves = (s: string) => [s.slice(0, s.length >> 1), s.slice(s.length >> 1)];
  content.forEach((c, index) => {
    const [block, deltas] =
      "thinking" in c
        ? [{ type: "thinking", thinking: "", signature: "" }, [...halves(c.thinking).map((thinking) => ({ type: "thinking_delta", thinking })), { type: "signature_delta", signature: c.signature }]]
        : "text" in c
          ? [{ type: "text", text: "" }, halves(c.text).map((text) => ({ type: "text_delta", text }))]
          : [{ type: "tool_use", id: c.id, name: c.tool, input: {} }, halves(c.json).map((partial_json) => ({ type: "input_json_delta", partial_json }))];
    events.push({ type: "content_block_start", index, content_block: block }, ...deltas.map((delta) => ({ type: "content_block_delta", index, delta })), { type: "content_block_stop", index });
  });
  return [...events, { type: "message_delta", delta: { stop_reason: stop }, usage: { output_tokens: 40 } }, { type: "message_stop" }];
}

const stream = (events: Ev[]) => new Response(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
const overloaded = { type: "error", error: { type: "overloaded_error", message: "Overloaded" } };

/** The real SDK over a fake network: answers in order, and keeps every request. */
function fake(answers: (Ev[] | Response | ((init: RequestInit) => Response))[], run: Partial<ClaudeRun> = {}) {
  const sent: Sent[] = [];
  const used: [string, Tokens][] = [];
  const ran: [string, unknown][] = [];
  const client = new Anthropic(
    claudeOptions(KEY, (async (url: string, init: RequestInit) => {
      sent.push({ url: String(url), body: JSON.parse(String(init.body)) });
      const next = answers[sent.length - 1];
      assert.ok(next, "one request too many");
      return typeof next === "function" ? next(init) : next instanceof Response ? next : stream(next);
    }) as unknown as typeof fetch),
  );
  const events = runClaude(
    { client, key: KEY, onUsage: (model, tokens) => used.push([model, { ...tokens }]) },
    {
      tone: "buddy",
      day: "2026-12-26",
      history: [{ role: "user", content: "hi" }],
      ...run,
      runTool: async (name, args) => {
        ran.push([name, args]);
        return run.runTool ? await run.runTool(name, args) : { ok: name };
      },
    },
  );
  return { events, sent, used, ran };
}

async function all(events: AsyncGenerator<ClaudeEvent>) {
  const out: ClaudeEvent[] = [];
  for await (const e of events) out.push(e);
  return out;
}
const shown = (events: ClaudeEvent[]) => events.map((e) => (e.type === "text" ? e.delta : "")).join("");
const plan = (id: string) => ({ tool: "plan_work", id, json: '{"task":"3 days, strength","lifter_wants":"make me a plan"}' });

// Bugs: a thinking block or its signature changed on the way back (the API refuses the turn), or parallel
// results split over several messages (the model stops asking for things side by side).
test("a tool loop sends the answer back unchanged and all results in one message", async () => {
  const t = fake([
    answer("tool_use", { thinking: "", signature: "sig==" }, { text: "Let me look." }, { tool: "get_prs", id: "t1", json: "" }, { tool: "search_exercises", id: "t2", json: '{"query":"bench"}' }),
    answer("end_turn", { thinking: "ok then", signature: "s2" }, { text: "Bench is up." }),
  ], { history: [{ role: "assistant", content: "Morning!" }, { role: "user", content: "how is bench?" }] });
  const events = await all(t.events);

  assert.deepEqual(t.sent[1].body.messages, [
    { role: "user", content: "how is bench?" },
    { role: "assistant", content: [
      { type: "thinking", thinking: "", signature: "sig==" },
      { type: "text", text: "Let me look." },
      { type: "tool_use", id: "t1", name: "get_prs", input: {} },
      { type: "tool_use", id: "t2", name: "search_exercises", input: { query: "bench" } },
    ] },
    { role: "user", content: [
      { type: "tool_result", tool_use_id: "t1", content: '{"ok":"get_prs"}' },
      { type: "tool_result", tool_use_id: "t2", content: '{"ok":"search_exercises"}' },
    ] },
  ]);
  assert.equal(shown(events), `Let me look.${BREAK}Bench is up.`);
  assert.deepEqual(events.at(-1), { type: "done", text: `Let me look.${BREAK}Bench is up.` });
  assert.deepEqual(events.filter((e) => e.type === "tool"), [{ type: "tool", name: "get_prs" }, { type: "tool", name: "search_exercises" }]);
  assert.deepEqual(t.used, Array(2).fill(["claude-haiku-5-5", { input: 10, cacheWrite: 20, cacheRead: 30, output: 40 }]));
  assert.equal(new URL(t.sent[0].url).origin, "https://api.anthropic.com");
});

// Bug: a date, tone or fact slips into the cached part, so every turn pays the full prompt again.
test("tools and fixed prompt are the same bytes whatever the day, tone and data, for both agents", async () => {
  const turn = async (day: string, tone: "buddy" | "professional", fact: string) => {
    const t = fake([answer("tool_use", plan("p")), answer("end_turn", { text: "Done." }), answer("end_turn", { text: "Here." })], { day, tone, runTool: async () => ({ fact }) });
    await all(t.events);
    return t.sent;
  };
  const [a, b] = [await turn("2026-12-26", "buddy", "squat 100"), await turn("2027-01-02", "professional", "squat 140")];
  const cached = ({ body }: Sent) => JSON.stringify([body.model, body.tools, body.system[0], body.output_config]);
  assert.deepEqual(a.map((s) => s.body.model), ["claude-haiku-5-5", "claude-sonnet-5-6", "claude-haiku-5-5"]);
  for (const i of [0, 1]) {
    assert.equal(cached(a[i]), cached(b[i]));
    assert.deepEqual(a[i].body.system[0].cache_control, { type: "ephemeral" });
    assert.notEqual(JSON.stringify(a[i].body), JSON.stringify(b[i].body));
  }
});

// Bugs: the planner's own words reach the lifter as chat, it starts without the lifter's data, or it saves two cards.
test("plan work goes to the planner and only its summary comes back", async () => {
  const card = { tool: "propose_plan", json: '{"name":"Base"}' };
  const heard: string[] = [];
  const t = fake([
    answer("tool_use", { text: "On it." }, plan("p")),
    answer("tool_use", { text: "secret working" }, { ...card, id: "c1" }, { ...card, id: "c2" }),
    answer("end_turn", { text: "Card saved. Three days." }),
    answer("end_turn", { text: "There you go." }),
  ], {
    history: [{ role: "user", content: "my knee hurts" }, { role: "assistant", content: "Noted." }, { role: "user", content: "make me a plan" }],
    runTool: async (name) => ({ from: name }),
    onPlannerTool: (name) => heard.push(name),
  });
  const events = await all(t.events);

  assert.equal(shown(events), `On it.${BREAK}There you go.`);
  assert.deepEqual(heard, ["propose_plan", "propose_plan"]);
  const brief = t.sent[1].body.messages[0].content as string;
  for (const part of ["3 days, strength", "Lifter: my knee hurts", "Coach: Noted.", 'get_gym: {"from":"get_gym"}', 'get_plan: {"from":"get_plan"}']) assert.ok(brief.includes(part), part);
  assert.equal(t.ran.filter(([name]) => name === "propose_plan").length, 1);
  assert.equal(t.sent[2].body.messages.at(-1).content[1].is_error, true);
  assert.deepEqual(JSON.parse(t.sent[3].body.messages.at(-1).content[0].content), { card_saved: true, summary: "secret working\n\nCard saved. Three days." });
  assert.deepEqual(t.used.map(([model]) => model), ["claude-haiku-5-5", "claude-sonnet-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"]);
});

// Bug: after a failure the coach tells the lifter about a plan that is not there, or retries the planner without end.
test("a failed planner is an error, tried once more and not a third time", async () => {
  const t = fake([
    answer("tool_use", plan("p1")), [overloaded],
    answer("tool_use", plan("p2")), answer("max_tokens", { text: "The pl" }),
    answer("tool_use", plan("p3")), answer("end_turn", { text: "It did not work." }),
  ]);
  await all(t.events);
  const results = [2, 4, 5].map((i) => t.sent[i].body.messages.at(-1).content[0]);
  assert.ok(results.every((r) => r.is_error));
  assert.match(results[0].content, /529: Overloaded\. No card was saved/);
  assert.match(results[2].content, /failed again/);
});

// Bug: the planner dies after saving its card, the coach reports a failure, and a second run saves another one.
test("a card that was saved before the planner failed is reported and not made twice", async () => {
  const t = fake([
    answer("tool_use", plan("p1")), answer("tool_use", { tool: "propose_plan", id: "c", json: "{}" }), [overloaded],
    answer("tool_use", plan("p2")), answer("end_turn", { text: "Look at the card." }),
  ]);
  await all(t.events);
  const [first, second] = [3, 4].map((i) => t.sent[i].body.messages.at(-1).content[0]);
  assert.equal(JSON.parse(first.content).card_saved, true);
  assert.match(second.content, /already saved/);
});

// Bugs: an empty bubble or silence after a stop we did not expect, or a half-written tool call that is run.
test("every way to stop ends in a sentence, and tools run only when the model asked for them", async () => {
  const half = { tool: "save_note", id: "t", json: '{"note":"kn' };
  const texts: Record<string, string> = {};
  for (const [stop, ...content] of [["refusal", { text: "Well, " }], ["max_tokens", { text: "Your week:" }, half], ["pause_turn"], ["something_new", half], ["tool_use"], ["end_turn", { thinking: "hm", signature: "s" }]] as const) {
    const t = fake([answer(stop, ...content)]);
    const done = (await all(t.events)).at(-1)!;
    assert.equal(done.type, "done");
    texts[stop] = done.type === "done" ? done.text : "";
    assert.deepEqual(t.ran, []);
  }
  const fallback = "I could not finish that. Please try again.";
  assert.deepEqual(texts, {
    refusal: "I can't help with that one. Try asking it another way.",
    max_tokens: `Your week:${BREAK}That got too long and I had to stop there. Ask me for a smaller part.`,
    pause_turn: fallback, something_new: fallback, tool_use: fallback, end_turn: fallback,
  });
});

// Bugs: half an answer is saved as a whole one because the SDK ends an aborted stream quietly, or what it cost is lost.
test("an interrupted or dropped answer fails and is still counted", async () => {
  const [start, open, delta] = answer("end_turn", { text: "x".repeat(120) });
  const abort = new AbortController();
  const hanging = (init: RequestInit) =>
    new Response(new ReadableStream({
      start(controller) {
        for (const e of [start, open, delta]) controller.enqueue(new TextEncoder().encode(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`));
        init.signal!.addEventListener("abort", () => controller.error(init.signal!.reason));
      },
    }), { headers: { "content-type": "text/event-stream" } });
  const cut = fake([hanging], { signal: abort.signal });
  await assert.rejects(async () => {
    for await (const e of cut.events) if (e.type === "text") abort.abort();
  }, LlmError);
  const dropped = fake([[start, open, delta]]);
  await assert.rejects(all(dropped.events), LlmError);
  for (const t of [cut, dropped]) assert.deepEqual(t.used, [["claude-haiku-5-5", { input: 10, cacheWrite: 20, cacheRead: 30, output: 20 }]]);
});

// Bugs: the key in an error text, a provider's status lost inside a stream, or the lifter waiting out a long rate limit.
test("errors carry the provider's status and short reason, never the key", { timeout: 10_000 }, async () => {
  const refuse = (status: number, message: string, headers = {}) => Response.json({ type: "error", error: { type: "x", message } }, { status, headers });
  const failure = async (first: Ev[] | Response) => {
    const e = await all(fake([first]).events).catch((e: unknown) => e);
    assert.ok(e instanceof LlmError);
    assert.ok(!JSON.stringify([e, e.message, e.stack]).includes(KEY));
    return [e.status, e.detail];
  };
  assert.deepEqual(await failure(refuse(401, `invalid x-api-key ${KEY}`)), [401, "invalid x-api-key [key]"]);
  assert.deepEqual(await failure(refuse(429, "slow down", { "retry-after": "3600" })), [429, "slow down"]);
  assert.deepEqual(await failure([overloaded]), [529, "Overloaded"]);
});

// Bug: the functions run another SDK version than the one these tests cover.
test("the functions load the SDK version that is tested here", () => {
  const { devDependencies } = JSON.parse(readFileSync("package.json", "utf8"));
  const loaded = [...readFileSync(new URL("./claude.ts", import.meta.url), "utf8").matchAll(/npm:@anthropic-ai\/sdk@([\d.]+)/g)].map((m) => m[1]);
  assert.deepEqual(new Set(loaded), new Set([devDependencies["@anthropic-ai/sdk"]]));
});

// Bug: the database refuses the usage row and the lifter loses an answer they paid for, or nobody can see that it happened.
test("usage that cannot be stored is logged without who it was, and does not fail the turn", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  const answers = [async () => ({ error: { code: "42P01", message: "row of user-1" } }), async () => Promise.reject(new Error("offline, user-1"))];
  const usage = usageRecorder({ rpc: () => answers.shift()!() } as unknown as Parameters<typeof usageRecorder>[0], "user-1");
  for (let i = 0; i < 2; i++) usage.onUsage("claude-haiku-5-5", { input: 0, cacheWrite: 0, cacheRead: 0, output: 1000 });
  await usage.stored();
  assert.deepEqual(log.mock.calls.map((c) => c.arguments), [
    ["llm usage not stored: claude-haiku-5-5, 500 micro-dollars, code 42P01"],
    ["llm usage not stored: claude-haiku-5-5, 500 micro-dollars, code no answer"],
  ]);
});
