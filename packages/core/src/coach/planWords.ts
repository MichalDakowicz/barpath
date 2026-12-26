import { BUBBLE_MARKER, splitBubbles } from "./bubbles";

// What the lifter reads with a card. The planner writes it into the tool that proposes the plan, code
// checks that nothing is missing, and the server sends it as the coach's reply: a model that retold it
// lost the amount to add and the deload.

const MAX = 300;
const say = (description: string) => ({ type: "string", minLength: 1, maxLength: MAX, description });

const FIELDS = {
  say_idea: say("The idea and why, with the numbers from their data that decided it. One or two short sentences."),
  say_add_weight: say("When to add weight and how much, in kg or %. One or two short sentences."),
  say_after_miss: say("What to do after missed reps. One short sentence."),
  say_deload: say("When to deload and how, or which signs call for one when no week is planned. One short sentence."),
  say_assumed: say("What you assumed or could not check. One short sentence."),
  say_also: say("Only if there is something: what the app cannot hold, what you left out, what to watch. One short sentence."),
};
type Field = keyof typeof FIELDS;

/** For a new plan. A change says these only where it alters them. */
const RULES: Partial<Record<Field, string>> = {
  say_add_weight: "how to add weight",
  say_after_miss: "what to do after a miss",
  say_deload: "when to deload",
  say_assumed: "what I assumed",
};
const required = (tool: string): Field[] => ["say_idea", ...(tool === "propose_plan" ? (Object.keys(RULES) as Field[]) : [])];

/** A proposing tool's schema with the words for the lifter in it, after the plan itself. */
export function withPlanWords<T extends { name: string; parameters: Record<string, unknown> }>(tool: T): T {
  const p = tool.parameters as { properties: Record<string, unknown>; required: string[] };
  return { ...tool, parameters: { ...p, properties: { ...p.properties, ...FIELDS }, required: [...p.required, ...required(tool.name)] } };
}

type Args = Record<string, unknown>;
// The bubble mark is ours, not the planner's.
const text = (v: unknown) => (typeof v === "string" ? splitBubbles(v).join(" ") : "");

const AMOUNT = /\d\s*(kg|kilo|%|percent|lbs?\b|pounds?)/i;

/** What the lifter would miss in a proposal, for the planner; empty when nothing. */
export function planWordsMissing(tool: string, args: Args): string[] {
  const missing = required(tool).filter((f) => !text(args[f])).map((f) => `${f} is missing`);
  const long = (Object.keys(FIELDS) as Field[]).filter((f) => text(args[f]).length > MAX).map((f) => `${f} is longer than ${MAX} characters`);
  const amount = text(args.say_add_weight);
  return [...missing, ...long, ...(amount && !AMOUNT.test(amount) ? ["say_add_weight has no amount in kg or %"] : [])];
}

/** The reply that goes with a saved card, in at most four bubbles. `outside`: why the plan stays outside the guide's range. */
export function planReply(tool: string, args: Args, outside?: unknown): string {
  const paragraph = (...parts: unknown[]) => parts.map(text).filter(Boolean).join("\n");
  const left = required(tool).filter((f) => !text(args[f])).flatMap((f) => RULES[f] ?? []);
  return [
    text(args.say_idea) || "The card is ready for you to look at.",
    paragraph(args.say_add_weight, args.say_after_miss, args.say_deload),
    paragraph(args.say_assumed, outside, args.say_also),
    left.length ? `I still owe you ${left.join(", ")}. Ask me before you start.` : "",
  ].filter(Boolean).join(`\n${BUBBLE_MARKER}\n`);
}
