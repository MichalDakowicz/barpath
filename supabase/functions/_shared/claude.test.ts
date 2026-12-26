import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import Anthropic from "@anthropic-ai/sdk";
import { claudeOptions, type ClaudeEvent, type ClaudeRun, runClaude, type Tokens } from "./claude.ts";
import { BREAK } from "./coachLoop.ts";
import { CLAUDE_COACH_TOOLS, COACH_TOOLS } from "./core.js";
import { LlmError } from "./llm.ts";
import { planningGuideSpec } from "./planningGuide.ts";
import { mcpTools } from "../mcp/specs.ts";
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
const plan = (id: string) => ({ tool: "plan_work", id, json: '{"task":"3 days, strength","lifter_wants":"make me a plan","health":"sore knee last year"}' });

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

// Bugs: the planner writes a plan from the coach's words, which have no ids; or its effort goes up with the coach's and it runs out of time.
test("the planner reads the data itself and keeps its own effort", async () => {
  const t = fake([answer("tool_use", plan("p")), answer("tool_use", { tool: "get_plan", id: "g", json: "" }), answer("end_turn", { text: "Done." }), answer("end_turn", { text: "Here." })], {
    runTool: async () => ({ as: "said" }), planRead: async () => ({ as: "saved" }),
  });
  await all(t.events);
  const planner = t.sent[1].body.messages[0].content;
  assert.ok(planner.includes('get_plan: {"as":"saved"}') && !planner.includes('"said"'));
  assert.equal(t.sent[2].body.messages.at(-1).content[0].content, '{"as":"saved"}');
  assert.deepEqual(t.sent.map((s) => s.body.output_config.effort), ["high", "medium", "medium", "high"]);
});

// Bugs: the planner works without the guide's rules or points at a safety section that was renamed; or the guide
// sends it to a tool that only an MCP client or the coach has, and it answers that it saved a plan.
test("the planner's fixed prompt holds the guide and names no tool it does not have", async () => {
  const t = fake([answer("tool_use", plan("p")), answer("end_turn", { text: "Done." }), answer("end_turn", { text: "Here." })]);
  await all(t.events);
  const { system, tools } = t.sent[1].body;
  const prompt: string = system[0].text;
  const cited = prompt.match(/section "([^"]+)"/)?.[1];
  for (const part of [`\n## ${cited}\n`, "\n## Defaults for an ordinary plan\n", "\n## Checklist before showing a plan\n", "**Who gets which blocks.**", "\n## Fix the draft\n"]) assert.ok(prompt.includes(part), part);
  const own = new Set(tools.map((tool: { name: string }) => tool.name));
  const others = [...COACH_TOOLS, ...CLAUDE_COACH_TOOLS, ...mcpTools].map((tool) => tool.name).filter((name) => !own.has(name) && name !== "show"); // an ordinary word in the prompt
  assert.ok(others.includes("save_plan") && others.includes("ask_user"));
  assert.deepEqual([...others, "activate", "allow_avoided", "cycle_start"].filter((name) => new RegExp(`\\b${name}\\b`).test(prompt)), []);
});

// Bugs: a long topic is cut at the limit for other results, or comes as one JSON line; the coach in the app is told
// to save plans itself; a mistyped topic ends the turn instead of telling the model which ones there are.
test("a topic of the guide arrives whole and as plain text, an unknown one is an error", async () => {
  const topics = planningGuideSpec.parameters.properties.topic.enum;
  const open = (topic: string) => ({ tool: "get_planning_guide", id: topic, json: JSON.stringify({ topic }) });
  const t = fake([answer("tool_use", ...topics.map(open), open("nonsense")), answer("end_turn", { text: "Three minutes." })]);
  await all(t.events);
  const results: { content: string; is_error?: true }[] = t.sent[1].body.messages.at(-1).content;
  topics.forEach((topic, i) => {
    const file = readFileSync(new URL(`../../../.claude/skills/workout-planning/references/${topic}.md`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
    if (topic !== "barpath") return assert.equal(results[i].content, file);
    assert.ok(results[i].content.length < file.length && !results[i].content.includes("save_plan"));
    assert.ok(results[i].content.includes(file.slice(file.indexOf("## Write week 1"), file.indexOf("## Where each fact"))));
  });
  const wrong = results.at(-1)!;
  assert.equal(wrong.is_error, true);
  assert.match(JSON.parse(wrong.content).error, /topic must be one of adjustments, /);
  assert.deepEqual(t.ran, []);
});

const words = {
  say_idea: "Bench three times a week, because it is your goal.", say_add_weight: "Add 2.5 kg once every set is done at RPE 8.", say_after_miss: "Missed reps: same weight again.",
  say_deload: "Week 5 is a deload.", say_assumed: "I assumed no pain.",
};
const card = (id: string, more: object = {}, tool = "propose_plan") => ({ tool, id, json: JSON.stringify({ name: "Base", ...words, ...more }) });
const rules = `${words.say_idea}${BREAK}${words.say_add_weight}\n${words.say_after_miss}\n${words.say_deload}${BREAK}${words.say_assumed}`;

// Bugs: a second model retells the plan's rules and loses the amount to add; the planner's working notes reach the lifter as chat;
// it starts without the lifter's data; or it saves two cards.
test("a saved card ends the turn with the planner's own words and no further request", async () => {
  const heard: string[] = [];
  const t = fake([answer("tool_use", { text: "On it." }, plan("p")), answer("tool_use", { text: "secret working" }, card("c1"), card("c2"))], {
    history: [{ role: "user", content: "my knee hurts" }, { role: "assistant", content: "Noted." }, { role: "user", content: "make me a plan" }],
    runTool: async (name) => ({ from: name }),
    onPlannerTool: (name) => heard.push(name),
  });
  const events = await all(t.events);

  assert.deepEqual(events.at(-1), { type: "done", text: `On it.${BREAK}${rules}` });
  assert.equal(shown(events), `On it.${BREAK}${rules}`);
  assert.deepEqual(t.used.map(([model]) => model), ["claude-haiku-5-5", "claude-sonnet-5-6"]);
  assert.deepEqual(heard, ["propose_plan", "propose_plan"]);
  assert.equal(t.ran.filter(([name]) => name === "propose_plan").length, 1);
  const brief = t.sent[1].body.messages[0].content as string;
  for (const part of ["3 days, strength", "sore knee last year", "training buddy", "Lifter: my knee hurts", "Coach: Noted.", 'get_gym: {"from":"get_gym"}', 'get_plan: {"from":"get_plan"}']) assert.ok(brief.includes(part), part);
});

// Bugs: a card goes out with "raise the loads when the cycle moves on" and no amount or deload; or a plan that was paid for is lost, or
// answered with an empty reply, because the planner never gets its words right.
test("missing words are sent back once, then the card goes out and says what it lacks", async () => {
  const vague = { say_add_weight: "Raise the loads when the cycle moves on.", say_deload: " " };
  const t = fake([answer("tool_use", plan("p")), answer("tool_use", card("c1", vague)), answer("tool_use", card("c2", { say_deload: undefined, say_assumed: "||| None." }))]);
  const done = (await all(t.events)).at(-1)!;
  const refused = t.sent[2].body.messages.at(-1).content[0];
  assert.equal(refused.is_error, true);
  assert.match(refused.content, /say_deload is missing; say_add_weight has no amount/);
  assert.equal(t.ran.filter(([name]) => name === "propose_plan").length, 1);
  assert.equal(done.type === "done" && done.text, [words.say_idea, `${words.say_add_weight}\n${words.say_after_miss}`, "None.", "I still owe you when to deload. Ask me before you start."].join(BREAK));

  const mute = fake([answer("tool_use", plan("p")), ...["c1", "c2"].map((id) => answer("tool_use", { tool: "propose_plan_change", id, json: '{"summary":"Curls out."}' }))]);
  assert.deepEqual((await all(mute.events)).at(-1), { type: "done", text: "The card is ready for you to look at." });
});

// Bugs: "in weeks 6 to 8, keep the volume bench at week 1 reps and weight", while the app prescribes other sets for those weeks;
// or the planner insists, and the lifter gets it anyway, or loses the plan.
test("what a later week asks for comes from code, never from the planner", async () => {
  const cycle = { blocks: [{ kind: "accumulation", weeks: 4 }, { kind: "deload", weeks: 1 }], say_deload: "Easy weeks are planned." };
  const wrong = { ...cycle, say_also: "Sleep enough. In weeks 6 to 8, keep volume bench at week 1 reps and weight." };
  const weeks = "The app sets every exercise for each week by itself. Bench in A, weeks 1 to 2: 4×4 @ 85 kg.";
  const t = fake([answer("tool_use", plan("p")), answer("tool_use", card("c1", wrong)), answer("tool_use", card("c2", wrong))], { runTool: async (name) => (name === "propose_plan" ? { weeks } : {}) });
  const done = (await all(t.events)).at(-1)!;
  assert.match(t.sent[2].body.messages.at(-1).content[0].content, /say_also names a week by its number/);
  assert.equal(t.ran.filter(([name]) => name === "propose_plan").length, 1);
  assert.equal(done.type === "done" && done.text, [words.say_idea, `${words.say_add_weight}\n${words.say_after_miss}\nEasy weeks are planned.`, weeks, `${words.say_assumed}\nSleep enough.`].join(BREAK));
});

// Bugs: the lifter is not told what stays outside the usual range; or keep_plan saves the version before the one that was sent last.
test("a plan that is kept says why, and only the last version can be kept", async () => {
  const count = async (name: string) => {
    if (name === "propose_plan") throw new Error("Not saved, off by the guide's count: quads");
    return {};
  };
  const keep = (id: string) => ({ tool: "keep_plan", id, json: '{"reason":"Quads get 7 sets, under the usual 10, so bench has room."}' });
  const kept = fake([answer("tool_use", plan("p")), answer("tool_use", card("c")), answer("tool_use", keep("k"))], { runTool: count });
  assert.deepEqual((await all(kept.events)).at(-1), { type: "done", text: `${rules}\nQuads get 7 sets, under the usual 10, so bench has room.` });

  const old = fake([answer("tool_use", plan("p")), answer("tool_use", card("c1")), answer("tool_use", card("c2", { say_idea: "" })), answer("tool_use", keep("k")), answer("end_turn", { text: "No card." }), answer("end_turn", { text: "Sorry." })], { runTool: count });
  await all(old.events);
  assert.equal(old.ran.some(([name]) => name === "keep_plan"), false);
  // Without a card the coach gets the planner's answer and speaks itself.
  assert.deepEqual(JSON.parse(old.sent[5].body.messages.at(-1).content[0].content), { card_saved: false, summary: "No card." });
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
  const [start, open, delta] = answer("end_turn", { text: `${"x".repeat(57)}. ${"x".repeat(61)}` });
  const abort = new AbortController();
  const cut = fake([openStream([start, open, delta])], { signal: abort.signal });
  await assert.rejects(async () => {
    for await (const e of cut.events) if (e.type === "text") abort.abort();
  }, LlmError);
  const dropped = fake([[start, open, delta]]);
  await assert.rejects(all(dropped.events), LlmError);
  for (const t of [cut, dropped]) assert.deepEqual(t.used, [["claude-haiku-5-5", { input: 10, cacheWrite: 20, cacheRead: 30, output: 20 }]]);
});

/** Answers like `events`, then stays open until the request is given up. */
const openStream = (events: Ev[]) => (init: RequestInit) =>
  new Response(new ReadableStream({
    start(controller) {
      for (const e of events) controller.enqueue(new TextEncoder().encode(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`));
      init.signal!.addEventListener("abort", () => controller.error(init.signal!.reason));
    },
  }), { headers: { "content-type": "text/event-stream" } });

// Bug: an interrupted request that was still thinking out of sight is counted as one token, so the month reads low.
test("hidden thinking of an unfinished request is counted by the time it took", { timeout: 10_000 }, async (t) => {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  const [start] = answer("end_turn");
  const thinking = { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "", signature: "" } };
  for (const [seconds, output] of [[20, 5000], [600, 16_000]]) {
    const abort = new AbortController();
    now = 0;
    const cut = fake([openStream([start, thinking])], { signal: abort.signal });
    setTimeout(() => ((now = seconds * 1000), abort.abort()), 20);
    await assert.rejects(all(cut.events), LlmError);
    assert.equal(cut.used[0][1].output, output);
  }
});

// Bugs: the coach starts a second planner run that the turn cannot finish, or a turn that ran out of time ends in a connection error.
test("a turn short of time starts no planner and always ends in a sentence", { timeout: 10_000 }, async () => {
  const [start, open, delta] = answer("end_turn", { text: "Let me " });
  const up = new AbortController();
  let left = 300_000;
  const clock = { up: up.signal, left: () => left };
  const late = fake([answer("tool_use", plan("p1")), () => ((left = 100_000), stream([overloaded])), answer("tool_use", plan("p2")), openStream([start, open, delta])], { clock });
  setTimeout(() => up.abort(), 50);
  const done = (await all(late.events)).at(-1)!;
  assert.deepEqual(late.sent.map((s) => s.body.model), ["claude-haiku-5-5", "claude-sonnet-5-6", "claude-haiku-5-5", "claude-haiku-5-5"]);
  assert.match(late.sent[3].body.messages.at(-1).content[0].content, /not enough time/);
  assert.equal(done.type === "done" && done.text, `Let${BREAK}I ran out of time before I could finish that. Ask me again, or for a smaller part.`);
});

// Bugs: the coach asks and plans in one step, so the question waits for minutes and the plan is made without the answer;
// or it asks in text and again as tiles, and the lifter reads the question twice, or sees the first one vanish.
test("the planner does not run next to a question, and the question is there once", async () => {
  const t = fake([answer("tool_use", { text: "Happy to. Which of these fits your week?" }, { tool: "ask_user", id: "a", json: "{}" }, plan("p"))], { runTool: async (name) => (name === "ask_user" ? { ask: { question: "How many days?", options: ["3", "4"] } } : {}) });
  const events = await all(t.events);
  assert.equal(t.sent.length, 1);
  assert.equal(shown(events), "Happy to. ");
  assert.deepEqual(events.filter((e) => e.type !== "text"), [{ type: "tool", name: "ask_user" }, { type: "done", text: `Happy to.${BREAK}How many days?`, ask: { question: "How many days?", options: ["3", "4"] } }]);
});

// Bug: the card ends the turn, so a note that was refused in the same step is lost and the health question comes again.
test("plan work waits until a refused note of the same step is put right", async () => {
  let refuse = true;
  const note = (id: string) => ({ tool: "save_note", id, json: "{}" });
  const t = fake([answer("tool_use", plan("p1"), note("n1")), answer("tool_use", note("n2"), plan("p2")), answer("tool_use", card("c"))], {
    runTool: async (name) => {
      if (name === "save_note" && refuse) throw ((refuse = false), new Error("not the lifter's words"));
      return {};
    },
  });
  await all(t.events);
  assert.deepEqual(t.sent.map((r) => r.body.model), ["claude-haiku-5-5", "claude-haiku-5-5", "claude-sonnet-5-6"]);
  assert.match(t.sent[1].body.messages.at(-1).content[0].content, /not started/);
});

// Bugs: after a picture the model has nothing to add, and the lifter reads "I could not finish that"; or a picture that
// was refused in the same step holds the plan back.
test("a picture can end the turn, and a refused one does not stop the plan", async () => {
  const show = { tool: "show", id: "s", json: '{"component":"volume"}' };
  const block = { id: "b", text: "Hard sets." };
  const t = fake([answer("tool_use", { text: "Here are your sets." }, show), answer("end_turn")], { runTool: async () => ({ block }) });
  const events = await all(t.events);
  assert.deepEqual(events.filter((e) => e.type === "block" || e.type === "done"), [{ type: "block", at: 1, block }, { type: "done", text: `Here are your sets.${BREAK}` }]);

  const refused = fake([answer("tool_use", show, plan("p")), answer("tool_use", card("c"))], {
    runTool: async (name) => {
      if (name === "show") throw new Error("no hard sets");
      return {};
    },
  });
  await all(refused.events);
  assert.deepEqual(refused.sent.map((r) => r.body.model), ["claude-haiku-5-5", "claude-sonnet-5-6"]);
});

// Bug: a blank text block between thinking and a tool call goes back, and the API refuses the rest of the turn.
test("blank text is left out of what goes back, thinking is not", async () => {
  const t = fake([answer("tool_use", { thinking: "", signature: "s" }, { text: "\n\n" }, { tool: "get_prs", id: "t", json: "" }), answer("end_turn", { text: "Hi." })]);
  await all(t.events);
  assert.deepEqual(t.sent[1].body.messages[1].content.map((b: Ev) => b.type), ["thinking", "tool_use"]);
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
