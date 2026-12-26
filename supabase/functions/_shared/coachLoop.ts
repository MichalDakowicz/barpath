// The coach's turn: stream the model's answer, run the tools it asks for, feed the results back,
// repeat until it answers in plain text. The model chooses; tools (code) do the maths and the I/O.

import { plainText, splitBubbles } from "./core.js";
import { chatStream, type Message, type Provider, type ToolSpec } from "./llm.ts";

/** A question the lifter answers by tapping one of the options. */
export interface Ask {
  question: string;
  options: string[];
}

/** A picture and the bubble of the reply it stands under, 0 for the first. Made by code, from the lifter's data. */
export type Placed = {
  at: number;
  block: { id: string; text: string };
};

export type CoachEvent = { type: "text"; delta: string } | { type: "tool"; name: string } | ({ type: "block" } & Placed) | { type: "done"; text: string; ask?: Ask };

export interface CoachRun {
  system: string;
  /** Earlier turns, oldest first, ending with the lifter's new message. */
  history: { role: "user" | "assistant"; content: string }[];
  tools: ToolSpec[];
  /** Runs one tool. A thrown error goes back to the model as the tool's result. */
  runTool: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  maxSteps?: number;
  signal?: AbortSignal;
}

// A tool result is data for the model, never more than this much of it.
const MAX_RESULT = 12_000;
export const FALLBACK = "I could not finish that. Please try again.";
// Text a step wrote before it called a tool is its own bubble; the chat splits on this.
export const BREAK = "\n|||\n";

export const asText = (v: unknown) => {
  const s = JSON.stringify(v ?? null);
  return s.length > MAX_RESULT ? `${s.slice(0, MAX_RESULT)}…(cut)` : s;
};

// Words that say nothing about what a question asks. "How many" and "which" do.
const FILLER = new Set("a an the you your i me my is are am do does did have has had can could would will to of in on at for per about with any or and yet now so then just still also it this that there please one".split(" "));
const keyWords = (question: string) => new Set((question.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => !FILLER.has(w)));

/** Whether two questions ask the same thing: the shorter one's words are nearly all in the longer one, and are at least half of it. */
function sameQuestion(a: string, b: string): boolean {
  const [short, long] = [keyWords(a), keyWords(b)].sort((x, y) => x.size - y.size);
  const shared = [...short].filter((w) => long.has(w)).length;
  return shared > 0 && shared >= short.size * 0.8 && shared >= long.size / 2;
}

// Sentences, lines and bubble marks with the space after them, so what stays keeps its line breaks.
const sentences = (text: string) => text.split(/(?<=[.!?…]["')\]]*\s+|\n|\|{3,})/);
const isQuestion = (sentence: string) => /\?["')\]\s|]*$/.test(sentence);

/** The text up to the questions it closes with. */
function beforeQuestions(parts: string[]): string {
  const end = parts.findLastIndex((s) => /[^\s|]/.test(s) && !isQuestion(s));
  return parts.slice(0, end + 1).join("");
}

/**
 * A turn that ends with a question to tap: what was said before it. Questions that close that text go
 * whatever their words, because the lifter can only answer the one to tap; an earlier one goes when it asks the same.
 */
export function askText(earlier: readonly string[], question: string): string {
  const kept = splitBubbles(beforeQuestions(sentences(earlier.join(BREAK)))).map((bubble: string) =>
    sentences(bubble).filter((s) => !(isQuestion(s) && sameQuestion(s, question))).join("").trim());
  return [...kept.filter(Boolean), question].join(BREAK);
}

/** A turn's text on its way to the lifter, a sentence at a time: a question waits until more follows, because ask_user may ask it instead. */
export function liveText() {
  let held = "";
  let lineStart = true;
  /** Without Markdown marks. They never stand across two pieces: each ends with a sentence, a line or a bubble. */
  const plain = (out: string): string => {
    // A # is a heading only at the start of a line.
    const clean = lineStart ? plainText(out) : plainText(`. ${out}`).slice(2);
    if (out) lineStart = /(\n|\|{3,})\s*$/.test(out);
    return clean;
  };
  return {
    /** Takes what was written and returns what can be shown. */
    add(delta: string): string {
      held += delta;
      const out = beforeQuestions(sentences(held).slice(0, -1));
      held = held.slice(out.length);
      return plain(out);
    },
    /** What is still held back. */
    rest(): string {
      const out = held;
      held = "";
      return plain(out);
    },
  };
}

export function* say(delta: string): Generator<{ type: "text"; delta: string }> {
  if (delta) yield { type: "text", delta };
}

const isAsk = (v: unknown): v is { ask: Ask } => !!v && typeof v === "object" && "ask" in v && typeof (v as { ask: Ask }).ask?.question === "string";

const isShown = (v: unknown): v is Pick<Placed, "block"> => !!v && typeof v === "object" && typeof (v as Placed).block?.text === "string";

/**
 * Where the pictures of a turn go: each under a message of its own, the next one the coach writes. `earlier`
 * is what it has written so far.
 */
export function placer() {
  let next = 0;
  return (earlier: readonly string[], block: Placed["block"]): { type: "block" } & Placed => {
    const at = Math.max(next, splitBubbles(earlier.join(BREAK)).length);
    next = at + 1;
    return { type: "block", at, block };
  };
}

/** Runs one tool the model asked for. A problem comes back as the result, for the model to act on; `ask` is a question for the lifter, `block` a picture. */
export async function callTool(run: Pick<CoachRun, "tools" | "runTool">, name: string, args: Record<string, unknown> | null): Promise<{ out: unknown; failed: boolean; ask?: Ask; block?: Placed["block"] }> {
  const fail = (error: string) => ({ out: { error }, failed: true });
  if (!run.tools.some((t) => t.name === name)) return fail(`unknown tool ${name}`);
  if (!args) return fail("arguments must be a JSON object");
  try {
    const out = await run.runTool(name, args);
    // The model gets the line with the numbers; the rest is for the app.
    if (isShown(out)) return { out: { shown: out.block.text }, failed: false, block: out.block };
    return { out, failed: false, ...(isAsk(out) && { ask: out.ask }) };
  } catch (e) {
    return fail(e instanceof Error ? e.message : "tool failed");
  }
}

export async function* runCoach(p: Provider, run: CoachRun, fetchImpl: typeof fetch = fetch): AsyncGenerator<CoachEvent> {
  const messages: Message[] = [{ role: "system", content: run.system }, ...run.history];
  const earlier: string[] = [];
  const live = liveText();
  const place = placer();

  for (let step = 0; step < (run.maxSteps ?? 6); step++) {
    let result;
    for await (const ev of chatStream(p, { messages, tools: run.tools, signal: run.signal }, fetchImpl)) {
      if (ev.type === "text") yield* say(live.add(ev.delta));
      else if (ev.type === "done") result = ev.result;
    }
    if (!result) break;
    if (!result.toolCalls.length) {
      yield* say(live.rest());
      yield { type: "done", text: [...earlier, result.text].join(BREAK) };
      return;
    }
    if (result.text.trim()) {
      earlier.push(result.text.trim());
      yield* say(live.add(BREAK));
    }
    messages.push({
      role: "assistant",
      content: result.text || null,
      tool_calls: result.toolCalls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: c.rawArguments || "{}" }, ...(c.extra !== undefined && { extra_content: c.extra }) })),
      ...(result.reasoningDetails && { reasoning_details: result.reasoningDetails }),
    });
    let asked: Ask | undefined;
    for (const call of result.toolCalls) {
      yield { type: "tool", name: call.name };
      const { out, ask, block } = await callTool(run, call.name, call.arguments);
      if (block) yield place(earlier, block);
      messages.push({ role: "tool", tool_call_id: call.id, content: asText(out) });
      asked = ask ?? asked;
    }
    // A question ends the turn: the lifter's tap is the next message.
    if (asked) {
      yield { type: "done", text: askText(earlier, asked.question), ask: asked };
      return;
    }
  }
  yield* say(live.rest() + FALLBACK);
  yield { type: "done", text: [...earlier, FALLBACK].join(BREAK) };
}
