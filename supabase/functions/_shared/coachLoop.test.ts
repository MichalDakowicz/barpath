import assert from "node:assert/strict";
import { test } from "node:test";
import { askText, BREAK, liveText, runCoach, type CoachEvent } from "./coachLoop.ts";

const sse = (...chunks: unknown[]) =>
  new Response([...chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`), "data: [DONE]\n\n"].join(""), { status: 200 });
const text = (t: string) => sse({ choices: [{ delta: { content: t }, finish_reason: "stop" }] });
const call = (id: string, name: string, args: string) =>
  sse({ choices: [{ delta: { tool_calls: [{ index: 0, id, function: { name, arguments: args } }] }, finish_reason: "tool_calls" }] });

const provider = { baseUrl: "https://x.test/v1", key: "k-secret-123", model: "m" };
const base = { system: "sys", history: [{ role: "user" as const, content: "hi" }], tools: [{ name: "calc_e1rm", description: "d", parameters: {} }] };
const collect = async (it: AsyncGenerator<CoachEvent>) => {
  const out: CoachEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
};

test("a tool call runs, its result goes back, then the answer streams", async () => {
  const bodies: any[] = [];
  const replies = [call("c1", "calc_e1rm", '{"weight":100,"reps":5}'), text("About 117 kg.")];
  const fetchImpl = (async (_u: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    return replies.shift()!;
  }) as typeof fetch;
  const ran: unknown[] = [];
  const events = await collect(runCoach(provider, { ...base, runTool: async (n, a) => (ran.push([n, a]), { e1rm: 116.7 }) }, fetchImpl));
  assert.deepEqual(ran, [["calc_e1rm", { weight: 100, reps: 5 }]]);
  assert.deepEqual(events.map((e) => e.type), ["tool", "text", "done"]);
  assert.equal((events.at(-1) as { text: string }).text, "About 117 kg.");
  const tool = bodies[1].messages.at(-1);
  assert.equal(tool.role, "tool");
  assert.equal(tool.tool_call_id, "c1");
  assert.equal(tool.content, '{"e1rm":116.7}');
});

test("a failing, unknown or malformed tool call goes back as an error, not a crash", async () => {
  const replies = [call("a", "calc_e1rm", "{}"), call("b", "nope", "{}"), call("c", "calc_e1rm", "[1]"), text("ok")];
  const results: string[] = [];
  const fetchImpl = (async (_u: string, init: RequestInit) => {
    const m = JSON.parse(String(init.body)).messages.at(-1);
    if (m.role === "tool") results.push(m.content);
    return replies.shift()!;
  }) as typeof fetch;
  const events = await collect(runCoach(provider, { ...base, runTool: async () => { throw new Error("weight must be positive"); } }, fetchImpl));
  assert.equal((events.at(-1) as { text: string }).text, "ok");
  assert.deepEqual(results, ['{"error":"weight must be positive"}', '{"error":"unknown tool nope"}', '{"error":"arguments must be a JSON object"}']);
});

test("stops after maxSteps of tool calls with a plain message", async () => {
  const fetchImpl = (async () => call("x", "calc_e1rm", "{}")) as typeof fetch;
  const events = await collect(runCoach(provider, { ...base, maxSteps: 2, runTool: async () => 1 }, fetchImpl));
  assert.equal(events.filter((e) => e.type === "tool").length, 2);
  assert.match((events.at(-1) as { text: string }).text, /could not finish/);
});

test("the key never reaches the events", async () => {
  const fetchImpl = (async () => new Response(JSON.stringify({ error: { message: "bad key k-secret-123" } }), { status: 401 })) as typeof fetch;
  await assert.rejects(collect(runCoach(provider, { ...base, runTool: async () => 1 }, fetchImpl)), (e: any) => !String(e.detail).includes("k-secret-123"));
});

test("a tool call's provider extras go back with it on the next request", async () => {
  const extra = { google: { thought_signature: "sig" } };
  const bodies: any[] = [];
  const replies = [sse({ choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "calc_e1rm", arguments: "{}" }, extra_content: extra }] }, finish_reason: "tool_calls" }] }), text("done")];
  const fetchImpl = (async (_u: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    return replies.shift()!;
  }) as typeof fetch;
  await collect(runCoach(provider, { ...base, runTool: async () => 1 }, fetchImpl));
  const sent = bodies[1].messages.find((m: any) => m.role === "assistant");
  assert.deepEqual(sent.tool_calls[0].extra_content, extra);
});

test("through OpenRouter, the thinking behind parallel tool calls goes back before their results", async () => {
  const details = [{ type: "reasoning.encrypted", data: "sig", id: "c1", index: 0 }];
  const bodies: any[] = [];
  const calls = ["c1", "c2"].map((id, index) => ({ index, id, function: { name: "calc_e1rm", arguments: "{}" } }));
  const replies = [sse({ choices: [{ delta: { reasoning_details: details } }] }, { choices: [{ delta: { tool_calls: calls }, finish_reason: "tool_calls" }] }), text("done")];
  const fetchImpl = (async (_u: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    return replies.shift()!;
  }) as typeof fetch;
  await collect(runCoach(provider, { ...base, runTool: async () => 1 }, fetchImpl));
  // Gemini also refuses results in between the calls of one step.
  assert.deepEqual(bodies[1].messages.slice(2).map((m: any) => m.role), ["assistant", "tool", "tool"]);
  assert.deepEqual(bodies[1].messages[2].reasoning_details, details);
});

test("a tool that returns a question ends the turn with it, so the lifter can tap an answer", async () => {
  const replies = [call("q1", "ask_user", '{"question":"How many days?","options":["3 days","4 days"]}')];
  let requests = 0;
  const fetchImpl = (async () => (requests++, replies.shift() ?? text("never"))) as typeof fetch;
  const ask = { question: "How many days?", options: ["3 days", "4 days"] };
  const events = await collect(runCoach(provider, { ...base, tools: [...base.tools, { name: "ask_user", description: "d", parameters: {} }], runTool: async () => ({ ask }) }, fetchImpl));
  assert.equal(requests, 1);
  assert.deepEqual(events.at(-1), { type: "done", text: "How many days?", ask });
});

// Bugs: the question shows twice, in the same words or in others ("Which of these fits?"); or an earlier, different question, or text that is no question, is lost with it.
test("a question that closes the text goes, an earlier one only when it is asked again", () => {
  const doctor = "Have you seen a doctor about the chest tightness yet?";
  assert.equal(askText(["That comes first.\n|||\nThen I'll set up the plan.\nHave you seen a doctor about it yet?"], doctor), ["That comes first.", "Then I'll set up the plan.", doctor].join(BREAK));
  assert.equal(askText([doctor], doctor), doctor);
  const chest = "Which best describes how your chest feels right now?";
  assert.equal(askText(["Usually normal soreness.\n|||\nI need to rule out more. Any tightness? Which of these fits?"], chest), ["Usually normal soreness.", "I need to rule out more.", chest].join(BREAK));
  assert.equal(askText(["Any pain?\n|||\nWhich of these fits?"], chest), chest);
  for (const other of ["How many minutes do you have a day? I need that too.", "You can train three days a week. Good."]) {
    assert.equal(askText([other], "How many days a week can you train?"), `${other}${BREAK}How many days a week can you train?`);
  }
});

test("text before a tool call becomes its own bubble and is kept in the saved text", async () => {
  const withText = sse(
    { choices: [{ delta: { content: "Let me look." }, finish_reason: null }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "calc_e1rm", arguments: "{}" } }] }, finish_reason: "tool_calls" }] },
  );
  const replies = [withText, text("About 117 kg.")];
  const fetchImpl = (async () => replies.shift()!) as typeof fetch;
  const events = await collect(runCoach(provider, { ...base, runTool: async () => ({}) }, fetchImpl));
  const streamed = events.flatMap((e) => (e.type === "text" ? [e.delta] : [])).join("");
  assert.equal(streamed, "Let me look.\n|||\nAbout 117 kg.");
  assert.equal((events.at(-1) as { text: string }).text, "Let me look.\n|||\nAbout 117 kg.");
});

// Bugs: the closing question is on screen and then gone when it comes as tiles; or a held sentence never arrives.
test("text is shown a sentence at a time, a question only once more follows", () => {
  const text = "Squat 102.5 kg.\nToo light? Then add 2.5 kg.\n|||\nAny pain? Or a click?";
  for (const size of [1, 3, 7, text.length]) {
    const live = liveText();
    let seen = "";
    for (let i = 0; i < text.length; i += size) seen += live.add(text.slice(i, i + size));
    assert.equal(seen, "Squat 102.5 kg.\nToo light? Then add 2.5 kg.\n");
    assert.equal(seen + live.rest(), text);
  }
});

// Bugs: the marks of Markdown show while the answer is written, when they come in two pieces or their text ends a sentence
// in between; or a # in the middle of a line goes as if it were a heading, and the saved text differs from the one on screen.
test("Markdown marks never reach the screen, wherever the stream is cut", () => {
  const text = "**Squat 102.5 kg. Three sets.** Go. # 3 of them\n## Then\n* bench 3*5\n|||\n# Rest **two days**.";
  const clean = "Squat 102.5 kg. Three sets. Go. # 3 of them\nThen\n* bench 3*5\n|||\nRest two days.";
  for (let size = 1; size <= text.length; size++) {
    const live = liveText();
    let seen = "";
    for (let i = 0; i < text.length; i += size) seen += live.add(text.slice(i, i + size));
    assert.equal(seen + live.rest(), clean, `pieces of ${size}`);
  }
});

// Bug: ask_user is refused, the model goes on in text, and the question it wrote is never shown.
test("a question that was held back is shown when ask_user was refused", async () => {
  const replies = [
    sse({ choices: [{ delta: { content: "Sure. Which days?" } }] }, { choices: [{ delta: { tool_calls: [{ index: 0, id: "q", function: { name: "ask_user", arguments: "{}" } }] }, finish_reason: "tool_calls" }] }),
    text("Tell me."),
  ];
  const fetchImpl = (async () => replies.shift()!) as typeof fetch;
  const events = await collect(runCoach(provider, { ...base, tools: [{ name: "ask_user", description: "d", parameters: {} }], runTool: async () => { throw new Error("options"); } }, fetchImpl));
  assert.equal(events.flatMap((e) => (e.type === "text" ? [e.delta] : [])).join(""), `Sure. Which days?${BREAK}Tell me.`);
});

// Bugs: the model gets the whole picture back and pays for every point of it; two pictures of one step land under the
// same message; or a picture hangs under what was said before the coach looked.
test("a picture goes to the app, one under each message to come, and only its line to the model", async () => {
  const bodies: { messages: { role: string; content: string }[] }[] = [];
  const replies = [
    sse({ choices: [{ delta: { content: "Let me look." } }] }, { choices: [{ delta: { tool_calls: ["a", "b"].map((id, index) => ({ index, id, function: { name: "show", arguments: `{"id":"${id}"}` } })) }, finish_reason: "tool_calls" }] }),
    text("Up 5 kg. ||| And your sets."),
  ];
  const fetchImpl = (async (_u: string, init: RequestInit) => (bodies.push(JSON.parse(String(init.body))), replies.shift()!)) as typeof fetch;
  const block = (id: unknown) => ({ id: String(id), text: `Picture ${id}.`, points: [1, 2, 3] });
  const events = await collect(runCoach(provider, { ...base, tools: [{ name: "show", description: "d", parameters: {} }], runTool: async (_n, a) => ({ block: block(a.id) }) }, fetchImpl));
  assert.deepEqual(events.filter((e) => e.type === "block"), [{ type: "block", at: 1, block: block("a") }, { type: "block", at: 2, block: block("b") }]);
  assert.deepEqual(bodies[1].messages.filter((m) => m.role === "tool").map((m) => m.content), ['{"shown":"Picture a."}', '{"shown":"Picture b."}']);
});
