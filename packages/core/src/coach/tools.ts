import { calcE1rm, calcLoad, calcPlates, weeklyVolume } from "./calc";
import { volumeGroups } from "../muscles";
import type { ExerciseLookup } from "../exercises";
import { HEALTH_NOTES } from "./healthNote";
import { NOTE_TOPICS } from "./noteWords";
import type { LoggedSet } from "../pr";
import type { PlateStock } from "../plates";

/** A tool as the model sees it (OpenAI function format, same shape as the adapter's ToolSpec). */
export interface CoachToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

const num = (description: string, extra: Record<string, unknown> = {}) => ({ type: "number", description, ...extra });
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });

/** Calculated by code, not by the model: the model chooses, the code does the maths. */
export const CALC_TOOLS: CoachToolSpec[] = [
  {
    name: "calc_e1rm",
    description: "Estimated one-rep max from a set. rir is reps left in the tank (optional).",
    parameters: obj({ weight: num("Weight in kg", { exclusiveMinimum: 0 }), reps: num("Reps done", { minimum: 1 }), rir: num("Reps in reserve", { minimum: 0 }) }, ["weight", "reps"]),
  },
  {
    name: "calc_load",
    description: "Weight to lift for a number of reps at a reps-in-reserve, from an e1RM. Rounds to the lifter's plates when bar_kg is given.",
    parameters: obj(
      { e1rm: num("Estimated 1RM in kg; the e1rm_for_calc_load of get_prs when it gives one", { exclusiveMinimum: 0 }), reps: num("Target reps", { minimum: 1 }), rir: num("Target reps in reserve", { minimum: 0 }), bar_kg: num("Bar weight; set for barbell lifts") },
      ["e1rm", "reps"],
    ),
  },
  {
    name: "plate_math",
    description: "Plates per side for a barbell weight, using the lifter's active gym.",
    parameters: obj({ weight: num("Target weight in kg", { exclusiveMinimum: 0 }) }, ["weight"]),
  },
  {
    name: "weekly_volume",
    description: "Hard sets in the last N days (default 7), each under its exercise's first muscle, and the same added up in the groups the app shows. A group covers everything in \"covers\", also what has no row of its own: rows and pull-ups count as lats and train the whole back. Warm-ups, cool-downs and skipped sets do not count.",
    parameters: obj({ days: num("Window length in days", { minimum: 1, maximum: 90 }) }),
  },
];

const str = (description: string, extra: Record<string, unknown> = {}) => ({ type: "string", description, ...extra });

/** Read tools: the Edge Function runs them with the lifter's own JWT, so RLS limits what they see. */
export const READ_TOOLS: CoachToolSpec[] = [
  { name: "get_profile", description: "The lifter's goal, tone, bar weight, effort scale (RPE or RIR) and the notes you saved about them.", parameters: obj({}) },
  { name: "get_gym", description: "The active gym: bars, plates, dumbbells, machines and other equipment. Null when none is set.", parameters: obj({}) },
  {
    name: "get_history",
    description: "Logged sets, newest first. Warm-ups and skipped sets are marked. Optionally one exercise and a number of days (default 30).",
    parameters: obj({ exercise_id: str("Exercise id from search_exercises or the history"), days: num("Window in days", { minimum: 1, maximum: 365 }), limit: num("Max sets", { minimum: 1, maximum: 150 }) }),
  },
  {
    name: "get_feedback",
    description:
      "The lifter's post-workout feedback per muscle (pump, workload, next-day soreness) and an overall performance row, newest first, plus hard sets in the last 7 days per muscle against their MEV and MRV. Optionally a number of days (default 14).",
    parameters: obj({ days: num("Window in days", { minimum: 1, maximum: 90 }) }),
  },
  {
    name: "get_readiness",
    description: "Read the lifter's training readiness score, contributing signals and reason. The client's local day takes precedence over the day argument. Null when there is too little data. Use the verdict to discuss training as planned, taking it lighter or attempting a PR.",
    parameters: obj({ day: str("Fallback calendar day (YYYY-MM-DD) when the client has no valid local day. Defaults to the current UTC day.") }),
  },
  { name: "get_prs", description: "Records per lift: best e1RM (an estimate) with the set and date behind it, the best sets really done, rep maxes (1 to 12 reps) and the latest PR. Optionally one exercise.", parameters: obj({ exercise_id: str("Exercise id") }) },
  { name: "get_plan", description: "The active plan: training weekdays (1 = Monday) and sessions with exercises and per-set targets. Null when none.", parameters: obj({}) },
  {
    name: "search_exercises",
    description: "Find exercises by name. Results carry the lifter's preference (like, dislike, avoid); never suggest 'avoid'.",
    parameters: obj({ query: str("Words in the name"), limit: num("Max results", { minimum: 1, maximum: 20 }) }, ["query"]),
  },
];

const NOTE_HEALTH = str("Only for these two. stop_sign: a symptom or condition a doctor has to look at before they train; no plan can be proposed until it is cleared. cleared: they say a doctor cleared them for training, or that the stop sign was a mistake. The date is added for you.", { enum: Object.keys(HEALTH_NOTES) });

/** save_note for an agent outside the app: its chat is not ours, so nothing can check its words. */
export const AGENT_SAVE_NOTE: CoachToolSpec = {
  name: "save_note",
  description: "Remember a lasting fact about the lifter (an injury, a preference, a schedule limit). One short sentence.",
  parameters: obj({ note: str("The fact", { maxLength: 500 }), health: NOTE_HEALTH }, ["note"]),
};

/** Write tools. None edits a plan: propose_plan_change creates a proposal the lifter accepts, edits or rejects. */
export const WRITE_TOOLS: CoachToolSpec[] = [
  {
    name: "propose_plan_change",
    description:
      "Propose a new version of the active plan's sessions. Send ALL sessions (changed and unchanged), each { id, name, exercises: [{ exerciseId, rest?, sets: [{ reps, weight?, rir?, kind? }] }] }, keeping existing ids. The lifter sees a diff and decides.",
    parameters: obj({ summary: str("One sentence: what changes and why", { maxLength: 500 }), sessions: { type: "array", description: "The full new session list", items: { type: "object" } } }, ["summary", "sessions"]),
  },
  {
    name: "ask_user",
    description:
      "Ask the lifter a question they answer by tapping a tile. Use it whenever you need a choice to go on (days per week, goal, which exercise, yes or no) instead of asking in text. One question at a time, 2 to 6 short answers. Your turn ends; their tap comes back as their next message.",
    parameters: obj({ question: str("The question", { maxLength: 300 }), options: { type: "array", description: "2 to 6 short answers", items: { type: "string", maxLength: 40 }, minItems: 2, maxItems: 6 } }, ["question", "options"]),
  },
  {
    name: "generate_plan",
    description:
      "Build a first plan with code (split, exercises from the lifter's gym and preferences, loads from their e1RMs) and propose it as a new plan the lifter accepts. Use when they have no plan or ask for a fresh one. Then explain it briefly; do not list every set.",
    parameters: obj({ days_per_week: num("Training days per week, 2 to 6", { minimum: 2, maximum: 6 }), name: str("Optional plan name", { maxLength: 80 }) }, ["days_per_week"]),
  },
  {
    name: "update_profile",
    description: "Change the lifter's goal (strength, hypertrophy, hybrid), coach tone (buddy, professional) or effort scale (rpe, rir). Only when they asked.",
    parameters: obj({ goal: str("strength | hypertrophy | hybrid", { enum: ["strength", "hypertrophy", "hybrid"] }), tone: str("buddy | professional", { enum: ["buddy", "professional"] }), effort_scale: str("rpe | rir", { enum: ["rpe", "rir"] }) }),
  },
  {
    name: "save_note",
    description: "Remember a lasting fact about the lifter (an injury, a preference, a schedule limit) in their own words.",
    parameters: obj(
      {
        note: str("The lifter's words, copied from one of their messages exactly as they stand there: no word of yours, none left out in between. Keep a \"no\" or \"not\" that belongs to them.", { maxLength: 450 }),
        topic: str("What the words are about, shown in front of them. Needed when they do not say it themselves, like \"Nothing\".", { enum: NOTE_TOPICS }),
        health: NOTE_HEALTH,
      },
      ["note"],
    ),
  },
];

/** A picture under the coach's answer. Only for a chat of ours: nobody else can draw it. */
export const SHOW_TOOL: CoachToolSpec = {
  name: "show",
  description:
    "Show the lifter a picture under your answer, drawn by the app from their own data. lift_trend: estimated max of a lift over the weeks (exercise_id, weeks). bar_load: a barbell loaded for a set (exercise_id, weight, sets, reps, rir); the weight has to be one they lifted, one from their plan, one from calc_load or one they named. session: the exercises of a session of their plan (session_id; without it the next one up). volume: hard sets a week per muscle against their range (days). Returns what it says, with the numbers.",
  parameters: obj(
    {
      component: str("What to show", { enum: ["lift_trend", "bar_load", "session", "volume"] }),
      exercise_id: str("Exercise id"),
      weeks: num("Weeks back, 12 by default", { minimum: 4, maximum: 52 }),
      weight: num("Weight on the bar in kg", { exclusiveMinimum: 0 }),
      sets: num("Sets", { minimum: 1, maximum: 20 }),
      reps: num("Reps", { minimum: 1, maximum: 30 }),
      rir: num("Reps in reserve", { minimum: 0, maximum: 10 }),
      session_id: str("The session's name in get_plan, or its id"),
      days: num("Days back, 7 by default", { minimum: 7, maximum: 84 }),
    },
    ["component"],
  ),
};

/** What the tools give the coach in our own chat: ready to be said. The planner and agents outside the app get the data itself. */
const READY: Record<string, string> = {
  get_gym: "The bar and plates the app loads with, and the dumbbells, machines and other equipment of the active gym. Without a saved gym it is the bar and plates of the profile, which count as set up.",
  get_plan:
    "The active plan as the lifter will do it. next_time: for each main lift the next day it comes up, with its sets, weight and plates per side. sessions: every session to come, the next one first, with its day and each exercise's sets. sets_a_week: hard sets a week the plan gives each muscle, and the range that works. Null when there is no plan.",
  get_history:
    "What was logged, by exercise and day, newest first, with equal sets counted. Warm-ups and skipped sets are marked. For one exercise also the same weight and reps on two days, with the effort compared. Optionally one exercise and a number of days (default 30).",
  get_prs:
    "Records per lift: best e1RM (an estimate) with the set and date behind it, the best sets really done, rep maxes (1 to 12 reps) and the latest PR. Optionally one exercise, then also with its next session in the plan.",
  weekly_volume:
    "Hard sets per muscle in the last N days (default 7), the range a week that works, whether they are in it, and what the plan gives a week, with its first day when it was not trained for all of those days: then the sets are not short of the plan. A group covers everything in \"covers\": rows and pull-ups train the whole back. Warm-ups, cool-downs and skipped sets do not count.",
  calc_load: "Weight for a number of reps at a reps-in-reserve, from an e1RM, on the lifter's plates when bar_kg is given. Only when the plan has no weight for the lift, or the lifter names other reps.",
};
const LIFT_ID = { exercise_id: str("squat, bench, deadlift, ohp, row, pullup, or an id from search_exercises") };
const withLiftId = (p: Record<string, unknown>) => {
  const properties = p.properties as Record<string, unknown>;
  return properties.exercise_id ? { ...p, properties: { ...properties, ...LIFT_ID } } : p;
};
export const READY_TOOLS: CoachToolSpec[] = [...READ_TOOLS, ...CALC_TOOLS].map((t) => ({ ...t, description: READY[t.name] ?? t.description, parameters: withLiftId(t.parameters) }));

/** Everything the coach can call. It changes plans itself, and for that it needs the plan as it is saved. */
export const COACH_TOOLS: CoachToolSpec[] = [
  ...READY_TOOLS.map((t) =>
    t.name === "get_plan" ? { ...t, parameters: obj({ template: { type: "boolean", description: "true: the saved plan with its ids instead, needed before propose_plan_change" } }) } : t),
  ...WRITE_TOOLS,
  SHOW_TOOL,
];

export interface CalcContext {
  sets: readonly LoggedSet[];
  bar: number;
  plates: readonly PlateStock[];
  now: Date;
  /** The lifter's own exercises. */
  lookup: ExerciseLookup;
}

type Args = Record<string, unknown>;
const pos = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
const nonNeg = (v: unknown): v is number | undefined => v === undefined || (typeof v === "number" && Number.isFinite(v) && v >= 0);

export class BadToolArgs extends Error {}

/** Runs a calc tool; throws BadToolArgs (the model gets the message back) for unusable arguments. Null for a name that is not a calc tool. */
export function runCalcTool(name: string, a: Args, ctx: CalcContext): unknown | null {
  switch (name) {
    case "calc_e1rm":
      if (!pos(a.weight) || !pos(a.reps) || !nonNeg(a.rir)) throw new BadToolArgs("weight and reps must be positive numbers");
      return calcE1rm({ weight: a.weight, reps: a.reps, rir: a.rir as number | undefined });
    case "calc_load":
      if (!pos(a.e1rm) || !pos(a.reps) || !nonNeg(a.rir) || !nonNeg(a.bar_kg)) throw new BadToolArgs("e1rm and reps must be positive numbers");
      return calcLoad({ e1rm: a.e1rm, reps: a.reps, rir: a.rir as number | undefined, bar: a.bar_kg as number | undefined, plates: ctx.plates });
    case "plate_math":
      if (!pos(a.weight)) throw new BadToolArgs("weight must be a positive number");
      return calcPlates({ weight: a.weight, bar: ctx.bar, plates: ctx.plates });
    case "weekly_volume": {
      const days = a.days === undefined ? 7 : a.days;
      if (typeof days !== "number" || !Number.isFinite(days) || days < 1 || days > 90) throw new BadToolArgs("days must be between 1 and 90");
      const to = ctx.now.toISOString();
      const muscles = weeklyVolume(ctx.sets, new Date(ctx.now.getTime() - days * 86_400_000).toISOString(), to, ctx.lookup);
      return { days, muscles, groups: volumeGroups(muscles) };
    }
    default:
      return null;
  }
}

/** Tools that change data. The lifter's interrupt waits until one of these has finished. */
export const SAVING_TOOLS: readonly string[] = ["generate_plan", "propose_plan_change", "propose_plan", "keep_plan", "update_profile", "save_note"];
