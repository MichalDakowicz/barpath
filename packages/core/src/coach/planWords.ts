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

/** "week 6", "weeks 6 to 8", "at week 1 reps", "6th week"; "in 6 weeks" is a length of time and stays. shortcut: English; in another language only the prompt keeps them out. */
const WEEK_NUMBER = /\bweeks?[\s-]*(\d|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)|\b(\d+(st|nd|rd|th)|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)[\s-]+weeks?\b/i;
/** Week 1 is what the planner wrote itself: "find the weight in week 1". */
const namesAWeek = (words: string) => WEEK_NUMBER.test(words.replace(/\bin (week (1|one)\b(?!\d)|the first week\b)/gi, ""));
/** In a plan with a cycle the app decides what each week asks for, and says so itself (cycleWords.ts). A change can be to such a plan. */
const appHasWeeks = (tool: string, args: Args) => tool === "propose_plan_change" || (Array.isArray(args.blocks) && args.blocks.length > 0);
/** The sentences that name no week by its number. */
const withoutWeeks = (words: string) => words.split(/(?<=[.!?…]["')\]]*)\s+/).filter((s) => !namesAWeek(s)).join(" ");

const AMOUNT = /\d\s*(kg|kilo|%|percent|lbs?\b|pounds?)/i;

/** What the lifter would miss in a proposal, for the planner; empty when nothing. */
export function planWordsMissing(tool: string, args: Args): string[] {
  const missing = required(tool).filter((f) => !text(args[f])).map((f) => `${f} is missing`);
  const long = (Object.keys(FIELDS) as Field[]).filter((f) => text(args[f]).length > MAX).map((f) => `${f} is longer than ${MAX} characters`);
  const weeks = appHasWeeks(tool, args) ? (Object.keys(FIELDS) as Field[]).filter((f) => namesAWeek(text(args[f]))).map((f) => `${f} names a week by its number: the app sets each week and tells the lifter itself, so leave the week numbers and what those weeks ask for out`) : [];
  const amount = text(args.say_add_weight);
  return [...missing, ...long, ...weeks, ...(amount && !AMOUNT.test(amount) ? ["say_add_weight has no amount in kg or %"] : [])];
}

/**
 * The reply that goes with a saved card, in at most five bubbles. `outside`: why the plan stays outside the guide's
 * range. `weeks`: what the app asks for in each week. A sentence that names a week after it was sent back stays out:
 * the lifter would train against the app.
 */
export function planReply(tool: string, args: Args, outside?: unknown, weeks?: unknown): string {
  const words = (v: unknown) => (appHasWeeks(tool, args) ? withoutWeeks(text(v)) : text(v));
  const paragraph = (...parts: unknown[]) => parts.map(words).filter(Boolean).join("\n");
  const left = required(tool).filter((f) => !text(args[f])).flatMap((f) => RULES[f] ?? []);
  return [
    words(args.say_idea) || "The card is ready for you to look at.",
    paragraph(args.say_add_weight, args.say_after_miss, args.say_deload),
    text(weeks),
    paragraph(args.say_assumed, outside, args.say_also),
    left.length ? `I still owe you ${left.join(", ")}. Ask me before you start.` : "",
  ].filter(Boolean).join(`\n${BUBBLE_MARKER}\n`);
}
