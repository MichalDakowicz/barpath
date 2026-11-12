// The coach's turn: stream the model's answer, run the tools it asks for, feed the results back,
// repeat until it answers in plain text. The model chooses; tools (code) do the maths and the I/O.

import { chatStream, type Message, type Provider, type ToolSpec } from "./llm.ts";

/** A question the lifter answers by tapping one of the options. */
export interface Ask {
  question: string;
  options: string[];
}

export type CoachEvent = { type: "text"; delta: string } | { type: "tool"; name: string } | { type: "done"; text: string; ask?: Ask };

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
const FALLBACK = "I could not finish that. Please try again.";
// Text a step wrote before it called a tool is its own bubble; the chat splits on this.
const BREAK = "\n|||\n";

const asText = (v: unknown) => {
  const s = JSON.stringify(v ?? null);
  return s.length > MAX_RESULT ? `${s.slice(0, MAX_RESULT)}…(cut)` : s;
};

export async function* runCoach(p: Provider, run: CoachRun, fetchImpl: typeof fetch = fetch): AsyncGenerator<CoachEvent> {
  const messages: Message[] = [{ role: "system", content: run.system }, ...run.history];
  const known = new Set(run.tools.map((t) => t.name));
  const earlier: string[] = [];
  const isAsk = (v: unknown): v is { ask: Ask } => !!v && typeof v === "object" && "ask" in v && typeof (v as { ask: Ask }).ask?.question === "string";

  for (let step = 0; step < (run.maxSteps ?? 6); step++) {
    let result;
    for await (const ev of chatStream(p, { messages, tools: run.tools, signal: run.signal }, fetchImpl)) {
      if (ev.type === "text") yield { type: "text", delta: ev.delta };
      else if (ev.type === "done") result = ev.result;
    }
    if (!result) break;
    if (!result.toolCalls.length) {
      yield { type: "done", text: [...earlier, result.text].join(BREAK) };
      return;
    }
    if (result.text.trim()) {
      earlier.push(result.text.trim());
      yield { type: "text", delta: BREAK };
    }
    messages.push({
      role: "assistant",
      content: result.text || null,
      tool_calls: result.toolCalls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: c.rawArguments || "{}" }, ...(c.extra !== undefined && { extra_content: c.extra }) })),
    });
    let asked: Ask | undefined;
    for (const call of result.toolCalls) {
      yield { type: "tool", name: call.name };
      let out: unknown;
      if (!known.has(call.name)) out = { error: `unknown tool ${call.name}` };
      else if (!call.arguments) out = { error: "arguments must be a JSON object" };
      else {
        try {
          out = await run.runTool(call.name, call.arguments);
        } catch (e) {
          out = { error: e instanceof Error ? e.message : "tool failed" };
        }
      }
      messages.push({ role: "tool", tool_call_id: call.id, content: asText(out) });
      if (isAsk(out)) asked = out.ask;
    }
    // A question ends the turn: the lifter's tap is the next message.
    if (asked) {
      yield { type: "done", text: [...earlier, asked.question].join(BREAK), ask: asked };
      return;
    }
  }
  yield { type: "text", delta: FALLBACK };
  yield { type: "done", text: [...earlier, FALLBACK].join(BREAK) };
}
