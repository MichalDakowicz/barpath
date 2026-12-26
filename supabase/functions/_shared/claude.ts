// The coach on Claude: Anthropic's own Messages API, with prompt caching, and two agents. The coach
// (Haiku) talks to the lifter. Plan work goes to the planner (Sonnet), which runs inside the coach's
// plan_work tool. A card it saves ends the turn with the planner's own words for the lifter; without a card
// it answers the coach with a short summary. Everything here speaks CoachEvents, like runCoach.
// A key never appears in an error, and nothing here logs.

import type Anthropic from "npm:@anthropic-ai/sdk@1.25.0";
import {
  CLAUDE_BASE_URL, CLAUDE_COACH_MODEL, CLAUDE_COACH_PROMPT, CLAUDE_COACH_TOOLS, CLAUDE_PLANNER_MODEL, CLAUDE_PLANNER_PROMPT, CLAUDE_PLANNER_TOOLS, PLANNER_FACTS, PLAN_WORK_MAX, PROPOSING_TOOLS,
  coachContext, plannerBrief, planReply, planWordsMissing,
} from "./core.js";
import { asText, askText, BREAK, callTool, type CoachEvent, type CoachRun, FALLBACK, liveText, placer, say } from "./coachLoop.ts";
import { LlmError, type ToolSpec } from "./llm.ts";
import { appGuideSpec, appPlanningGuide, plannerGuide } from "./planningGuide.ts";

type Client = Pick<Anthropic, "messages">;
type Message = Anthropic.MessageParam;
type Turn = CoachRun["history"];

export interface Tokens {
  input: number;
  cacheWrite: number;
  cacheRead: number;
  output: number;
}
/** Called once for every request that cost something, also a failed or interrupted one. */
export type OnUsage = (model: string, tokens: Tokens) => void;

// The bundled core is JavaScript, so its specs need their type back.
const COACH_TOOLS = [...(CLAUDE_COACH_TOOLS as ToolSpec[]), appGuideSpec];
const PLANNER_TOOLS = [...(CLAUDE_PLANNER_TOOLS as ToolSpec[]), appGuideSpec];
const PLANNER_PROMPT = `${CLAUDE_PLANNER_PROMPT}\n\n${plannerGuide}`;

/** `failed`: the turn ended without a real answer; `text` then holds a sentence that says so. */
export type ClaudeEvent = CoachEvent | { type: "done"; text: string; failed: true; ask?: undefined };

const COACH_STEPS = 8;
const PLANNER_STEPS = 12;
// Safety stops far above a normal answer, thinking included. They are not there to save money.
const COACH_MAX_TOKENS = 16_000;
const PLANNER_MAX_TOKENS = 32_000;
/** A whole turn. The runtime's own limits must allow it: deploy/functions/remote.sh. */
export const CLAUDE_TURN_MS = 330_000;
const PLANNER_MS = 270_000;
/** Kept back from the planner, so the coach can still say how it went. */
const COACH_MS = 40_000;
/** With less than this a planner run would be paid for and cut off. */
const PLANNER_MIN_MS = 120_000;
const PLANNER_RUNS = 2;
const PLANNER_CHAT = 6;
/** Waiting longer than this for a rate limit is worse for the lifter than being told. */
const MAX_RETRY_AFTER = 10;

const REFUSED = "I can't help with that one. Try asking it another way.";
const TIME_UP = "I ran out of time before I could finish that. Ask me again, or for a smaller part.";
const CUT_OFF = "That got too long and I had to stop there. Ask me for a smaller part.";

/** Faster than the models usually write: an unfinished request should count a little too much, not too little. */
const TOKENS_PER_SECOND: Record<string, number> = { [CLAUDE_COACH_MODEL]: 250, [CLAUDE_PLANNER_MODEL]: 120 };

type Fetch = typeof fetch;

/** Options for the SDK's client: only this key, only Anthropic's own address, no logging. */
export function claudeOptions(key: string, fetchImpl: Fetch = fetch) {
  return {
    apiKey: key,
    // Explicit, so nothing is picked up from the environment.
    authToken: null,
    baseURL: CLAUDE_BASE_URL,
    logLevel: "off" as const,
    fetch: async (input: Parameters<Fetch>[0], init?: RequestInit) => {
      // A redirect must not carry the key to another host.
      const res = await fetchImpl(input, { ...init, redirect: "error" });
      if (res.ok || !(Number(res.headers.get("retry-after")) > MAX_RETRY_AFTER)) return res;
      const headers = new Headers(res.headers);
      headers.set("x-should-retry", "false");
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
    },
  };
}

/** Loaded when it is needed, so the other providers never depend on it. */
export async function claudeClient(key: string): Promise<Client> {
  const { default: Anthropic } = await import("npm:@anthropic-ai/sdk@1.25.0");
  return new Anthropic(claudeOptions(key));
}

/** Status for an error that arrived inside a stream, where there is no HTTP status any more. */
const STREAM_ERRORS: Record<string, number> = { authentication_error: 401, billing_error: 402, permission_error: 403, rate_limit_error: 429, overloaded_error: 529 };

/** The SDK's error as the one the coach already reports: a status and the provider's short, key-free reason. */
function toLlmError(e: unknown, key: string): LlmError {
  if (e instanceof LlmError) return e;
  const err = e as { status?: number; type?: string | null; apiMessage?: string | null } | null;
  // No status and no type: it never reached the provider.
  const status = err?.status ?? (err?.type ? (STREAM_ERRORS[err.type] ?? 502) : 0);
  return new LlmError(status, String(err?.apiMessage ?? "").replaceAll(key, "[key]").slice(0, 200));
}

interface Agent {
  model: string;
  /** The same bytes for every lifter and turn: everything up to here is cached, tools included. */
  prompt: string;
  /** What differs between turns. */
  context?: string;
  tools: ToolSpec[];
  maxSteps: number;
  maxTokens: number;
  /** The same for every request of an agent: a change of it empties the cache. */
  effort: "medium" | "high";
}

/** Our own reason to stop, next to the API's. */
const OUT_OF_TIME = "out_of_time";

interface Answer {
  stop: string;
  text: string;
  /** The model's turn as it has to be sent back. */
  content: Anthropic.ContentBlockParam[];
  calls: { id: string; name: string; args: Record<string, unknown> | null }[];
}

export interface Claude {
  client: Client;
  /** Only to keep it out of error messages. */
  key: string;
  onUsage: OnUsage;
}

function parseArgs(raw: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(raw || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

/**
 * One request: yields the text as it is written, as far as `live` lets it, returns the whole answer, and
 * always reports what it used. `signal` gives it up, `up` says that time ran out: then what came so far is
 * the answer.
 */
async function* request(c: Claude, agent: Agent, messages: Message[], live: ReturnType<typeof liveText>, signal?: AbortSignal, up?: AbortSignal): AsyncGenerator<CoachEvent, Answer> {
  // Raw events instead of the SDK's own message builder: blocks go back exactly as they came.
  const blocks: Record<string, unknown>[] = [];
  const inputs: string[] = [];
  const tokens: Tokens = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
  let stop: string | null = null;
  let ended = false;
  let counted = false;
  let written = 0;
  let startedAt: number | undefined;
  const count = (u: { input_tokens?: number | null; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null; output_tokens?: number | null }) => {
    tokens.input = u.input_tokens ?? tokens.input;
    tokens.cacheWrite = u.cache_creation_input_tokens ?? tokens.cacheWrite;
    tokens.cacheRead = u.cache_read_input_tokens ?? tokens.cacheRead;
    tokens.output = u.output_tokens ?? tokens.output;
  };
  try {
    const stream = await c.client.messages.create(
      {
        model: agent.model,
        max_tokens: agent.maxTokens,
        output_config: { effort: agent.effort },
        // Caches the growing end of a tool loop; the block below caches the fixed start.
        cache_control: { type: "ephemeral" },
        system: [{ type: "text", text: agent.prompt, cache_control: { type: "ephemeral" } }, ...(agent.context ? [{ type: "text" as const, text: agent.context }] : [])],
        tools: agent.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters as Anthropic.Tool.InputSchema })),
        messages,
        stream: true,
      },
      { signal: AbortSignal.any([signal, up].filter((s) => s !== undefined)) },
    );
    for await (const ev of stream) {
      switch (ev.type) {
        case "message_start":
          startedAt = performance.now();
          count(ev.message.usage);
          break;
        case "content_block_start":
          blocks[ev.index] = { ...ev.content_block };
          inputs[ev.index] = "";
          break;
        case "content_block_delta": {
          const block = blocks[ev.index];
          if (!block) break;
          const d = ev.delta;
          if (d.type === "text_delta") {
            block.text = `${block.text ?? ""}${d.text}`;
            written += d.text.length;
            yield* say(live.add(d.text));
          } else if (d.type === "thinking_delta") {
            block.thinking = `${block.thinking ?? ""}${d.thinking}`;
            written += d.thinking.length;
          } else if (d.type === "signature_delta") block.signature = d.signature;
          else if (d.type === "input_json_delta") {
            inputs[ev.index] += d.partial_json;
            written += d.partial_json.length;
          }
          break;
        }
        case "message_delta":
          stop = ev.delta.stop_reason;
          count(ev.usage);
          counted = true;
          break;
        case "message_stop":
          ended = true;
      }
    }
    // The SDK ends an aborted or dropped stream quietly; half an answer must not pass for a whole one.
    if (!ended || !stop) throw new LlmError(0, "");
  } catch (e) {
    if (!up?.aborted || signal?.aborted) throw toLlmError(e, c.key);
    stop = OUT_OF_TIME;
  } finally {
    // shortcut: a stopped request never says what it used, and hidden thinking does not show, so its output counts as full speed the whole time; replace it once the API reports usage as it goes
    if (!counted && startedAt !== undefined) {
      const atFullSpeed = Math.ceil(((performance.now() - startedAt) / 1000) * TOKENS_PER_SECOND[agent.model]);
      tokens.output = Math.min(agent.maxTokens, Math.max(tokens.output, Math.ceil(written / 3), atFullSpeed));
    }
    if (tokens.input + tokens.cacheWrite + tokens.cacheRead + tokens.output > 0) c.onUsage(agent.model, tokens);
  }

  const calls: Answer["calls"] = [];
  const content: Record<string, unknown>[] = [];
  blocks.forEach((block, i) => {
    if (block.type === "tool_use") {
      const args = parseArgs(inputs[i]);
      calls.push({ id: block.id as string, name: block.name as string, args });
      content.push({ ...block, input: args ?? {} });
    } else if (block.type !== "text" || (block.text as string).trim()) content.push(block); // the API refuses a blank text block
  });
  return { stop, content: content as unknown as Anthropic.ContentBlockParam[], calls, text: blocks.map((b) => (b.type === "text" ? b.text : "")).join("") };
}

/** A topic of the guide goes back whole and as it is; every other result is data with a limit. */
const resultText = (name: string, out: unknown) => (name === appGuideSpec.name && typeof out === "string" ? out : asText(out));

/** An agent's whole turn: ask, run the tools it wants, repeat until it answers in plain text or a tool leaves a `reply` to end with. */
async function* runAgent(c: Claude, agent: Agent, first: Message[], run: Pick<CoachRun, "runTool" | "signal"> & { up: AbortSignal; reply?: () => string }): AsyncGenerator<ClaudeEvent> {
  const messages = [...first];
  const earlier: string[] = [];
  const live = liveText();
  const place = placer();
  let shown = false;
  const failed = (sentence: string) => ({ type: "done" as const, text: [...earlier, sentence].join(BREAK), failed: true as const });

  for (let step = 0; step < agent.maxSteps; step++) {
    const answer = yield* request(c, agent, messages, live, run.signal, run.up);
    const text = answer.text.trim();

    // After a picture the model can have nothing to add to what it said before it.
    if (answer.stop === "end_turn" && (text || (shown && earlier.length))) {
      yield* say(live.rest());
      yield { type: "done", text: [...earlier, answer.text].join(BREAK) };
      return;
    }
    if (answer.stop !== "tool_use" || !answer.calls.length) {
      const sentence =
        answer.stop === "refusal" ? REFUSED
        : answer.stop === OUT_OF_TIME ? TIME_UP
        : answer.stop === "max_tokens" || answer.stop === "model_context_window_exceeded" ? CUT_OFF
        : FALLBACK;
      yield* say(live.rest() + (text ? BREAK : "") + sentence);
      // What a refused answer said before it stopped is not an answer.
      if (text && answer.stop !== "refusal") earlier.push(text);
      yield failed(sentence);
      return;
    }

    if (text) {
      earlier.push(text);
      yield* say(live.add(BREAK));
    }
    // Plan work costs minutes and money and can end the turn. So what the lifter answers comes first, and so
    // does a note that was refused: nobody would send it again.
    const asking = answer.calls.some((call) => call.name === "ask_user");
    const start = (call: Answer["calls"][number]) => callTool({ tools: agent.tools, runTool: run.runTool }, call.name, call.args);
    for (const call of answer.calls) if (!(asking && call.name === "plan_work")) yield { type: "tool", name: call.name };
    const others = await Promise.all(answer.calls.map((call) => (call.name === "plan_work" ? undefined : start(call))));
    for (const r of others) {
      if (!r?.block) continue;
      shown = true;
      yield place(earlier, r.block);
    }
    const wait = asking ? "the lifter answers your question first" : others.some((r, i) => r?.failed && answer.calls[i].name !== "show") ? "another call of this step failed, see to that first" : "";
    const results = await Promise.all(
      answer.calls.map((call, i) => others[i] ?? (wait ? { out: { error: `not started: ${wait}` }, failed: true, ask: undefined } : start(call))),
    );
    messages.push(
      { role: "assistant", content: answer.content },
      { role: "user", content: results.map(({ out, failed }, i) => ({ type: "tool_result", tool_use_id: answer.calls[i].id, content: resultText(answer.calls[i].name, out), ...(failed && { is_error: true }) })) },
    );
    // A question ends the turn: the lifter's tap is the next message.
    const ask = results.findLast((r) => r.ask)?.ask;
    if (ask) {
      yield { type: "done", text: askText(earlier, ask.question), ask };
      return;
    }
    const reply = run.reply?.();
    if (reply) {
      yield* say(live.rest() + reply);
      yield { type: "done", text: [...earlier, reply].join(BREAK) };
      return;
    }
  }
  yield* say(live.rest() + FALLBACK);
  yield failed(FALLBACK);
}

export interface ClaudeRun extends Pick<CoachRun, "history" | "runTool" | "signal"> {
  tone: "buddy" | "professional";
  /** The lifter's day, YYYY-MM-DD. */
  day: string;
  /** Stop signs from the lifter's notes that no doctor has cleared yet. */
  stopSigns?: string[];
  /** The note with the doctor's yes, when it settled every stop sign. */
  cleared?: string;
  /** Runs a tool for the planner, which gets the data itself where the coach gets it ready to say. `runTool` without it. */
  planRead?: CoachRun["runTool"];
  /** A tool the planner started, for the chat's "working on it" line. */
  onPlannerTool?: (name: string) => void;
  clock?: Clock;
}

/** The turn's time: `up` fires when it is over, `left` is what remains in milliseconds. */
interface Clock {
  up: AbortSignal;
  left: () => number;
}

function turnClock(): Clock {
  const end = performance.now() + CLAUDE_TURN_MS;
  return { up: AbortSignal.timeout(CLAUDE_TURN_MS), left: () => end - performance.now() };
}

/** The plan_work tool: one planner run a turn, a second only when the first one failed. `reply` is what the lifter hears once a card is saved. */
function planWork(c: Claude, run: ClaudeRun, chat: Turn, clock: Clock) {
  let runs = 0;
  let blocked = "";
  let card = "";
  let reply = "";
  const start = async (args: Record<string, unknown>): Promise<unknown> => {
    const texts = [args.task, args.lifter_wants, args.health].map((v) => (typeof v === "string" ? v.trim() : ""));
    if (texts.some((t) => !t || t.length > PLAN_WORK_MAX)) throw new Error(`task, lifter_wants and health must be 1 to ${PLAN_WORK_MAX} characters`);
    const [task, lifterWants, health] = texts;
    if (blocked) throw new Error(blocked);
    const time = Math.min(PLANNER_MS, clock.left() - COACH_MS);
    if (time < PLANNER_MIN_MS) throw new Error("there is not enough time left in this turn for the planner; tell the lifter in a sentence and offer to do it next");
    blocked = "the planner is already at work; use its answer";
    runs++;

    /** The last proposal that got as far as the count, for keep_plan. */
    let proposal: { name: string; args: Record<string, unknown> } | undefined;
    let sentBack = false;
    const runTool = async (name: string, toolArgs: Record<string, unknown>) => {
      if (!PROPOSING_TOOLS.includes(name)) return await (name === appGuideSpec.name ? run.runTool : (run.planRead ?? run.runTool))(name, toolArgs);
      if (card) throw new Error("a card is already being saved");
      const keeps = name === "keep_plan";
      if (!keeps) proposal = undefined;
      else if (!proposal) throw new Error("there is nothing to keep; send the plan or the change itself, whole");
      // Once: a plan that was paid for is not lost over its words. planReply then says what they lack.
      const missing: string[] = keeps || sentBack ? [] : planWordsMissing(name, toolArgs);
      if (missing.length) {
        sentBack = true;
        throw new Error(`Not saved, the lifter would not know how to run it: ${missing.join("; ")}. Send the call again whole.`);
      }
      proposal ??= { name, args: toolArgs };
      card = "saving";
      try {
        const out = await run.runTool(name, toolArgs);
        card = "saved";
        reply = planReply(proposal.name, proposal.args, keeps ? toolArgs.reason : undefined, (out as { weeks?: unknown } | null)?.weeks);
        return out;
      } catch (e) {
        card = "";
        throw e;
      }
    };

    let summary = "";
    let problem = "it did not finish";
    try {
      const up = AbortSignal.any([AbortSignal.timeout(time), clock.up]);
      const facts = await Promise.all(PLANNER_FACTS.map(async (name) => [name, asText((await callTool({ tools: PLANNER_TOOLS, runTool }, name, {})).out)] as const));
      const brief = plannerBrief({ day: run.day, task, lifterWants, health, tone: run.tone, chat: chat.slice(-PLANNER_CHAT), facts });
      const agent = { model: CLAUDE_PLANNER_MODEL, prompt: PLANNER_PROMPT, tools: PLANNER_TOOLS, maxSteps: PLANNER_STEPS, maxTokens: PLANNER_MAX_TOKENS, effort: "medium" as const };
      for await (const ev of runAgent(c, agent, [{ role: "user", content: brief }], { runTool, signal: run.signal, up, reply: () => reply })) {
        if (ev.type === "tool") run.onPlannerTool?.(ev.name);
        else if (ev.type === "done" && !("failed" in ev)) summary = ev.text.replaceAll(BREAK, "\n\n");
      }
      if (up.aborted) problem = "it ran out of time";
    } catch (e) {
      if (!(e instanceof LlmError)) throw e;
      problem = e.status ? `the provider answered ${e.status}${e.detail && `: ${e.detail}`}` : "it lost its connection";
    }
    // The turn ends here with `reply`, so no model reads this.
    if (reply) return { card_saved: true };
    if (summary) {
      blocked = "the planner has already run this turn; use its answer";
      return { card_saved: false, summary };
    }
    blocked = runs < PLANNER_RUNS ? "" : "the planner failed again; tell the lifter and stop here";
    throw new Error(`the planner failed: ${problem}. No card was saved.`);
  };
  return { start, reply: () => reply };
}

/** The coach's turn on Claude: the same events as runCoach. */
export function runClaude(c: Claude, turn: ClaudeRun): AsyncGenerator<ClaudeEvent> {
  // The guide is the same for everyone, so it needs none of the lifter's own tools.
  const run: ClaudeRun = { ...turn, runTool: async (name, args) => (name === appGuideSpec.name ? appPlanningGuide(args.topic) : await turn.runTool(name, args)) };
  // The API wants the lifter to speak first; the history window can start with the coach.
  const history = run.history.slice(run.history.findIndex((m) => m.role === "user"));
  const clock = run.clock ?? turnClock();
  const plan = planWork(c, run, history, clock);
  const agent = { model: CLAUDE_COACH_MODEL, prompt: CLAUDE_COACH_PROMPT, context: coachContext(run.tone, run.day, run.stopSigns, run.cleared), tools: COACH_TOOLS, maxSteps: COACH_STEPS, maxTokens: COACH_MAX_TOKENS, effort: "high" as const };
  return runAgent(c, agent, history, {
    signal: run.signal,
    up: clock.up,
    reply: plan.reply,
    runTool: (name, args) => (name === "plan_work" ? plan.start(args) : run.runTool(name, args)),
  });
}

/** One tiny request, to show that a key works. */
export async function testClaude(c: Claude, signal: AbortSignal): Promise<string> {
  const agent = { model: CLAUDE_COACH_MODEL, prompt: "Reply with the single word: ok", tools: [], maxSteps: 1, maxTokens: 1024, effort: "medium" as const };
  const answer = request(c, agent, [{ role: "user", content: "Say ok." }], liveText(), signal);
  for (;;) {
    const { done, value } = await answer.next();
    if (done) return value.text.trim().slice(0, 80);
  }
}
