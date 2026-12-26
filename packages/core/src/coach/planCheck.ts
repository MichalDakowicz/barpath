import type { Exercise, ExerciseLookup } from "../exercises";
import { primaryMuscles } from "../muscles";
import type { PlanExercise, PlanSession } from "../plan";
import type { Experience, Goal } from "../profile";
import { isWorkSet } from "../setKind";

// Counts a plan the way the workout-planning guide does (volume-frequency.md, and the checklist in
// SKILL.md), so the coach's planner never has to. The apps count differently: see ../volume.ts.

const GUIDE_MUSCLES = ["chest", "back", "quads", "hamstrings", "glutes", "front delts", "side/rear delts", "triceps", "biceps", "calves", "abs"] as const;
type GuideMuscle = (typeof GUIDE_MUSCLES)[number];

/** An exercise with the library's secondary muscles, for the ones the guide's table has no row for. */
export type CountedExercise = Exercise & { helpers?: readonly string[] };

export interface PlanCheckInput {
  sessions: readonly PlanSession[];
  trainingDays: readonly number[];
  goal: Goal;
  experience: Experience | null;
  /** The longest session the lifter wants; null: no limit known. */
  minutes: number | null;
  /** The lifts they named; none: squat, bench and deadlift. */
  mainLifts: readonly string[];
  lookup: (id: string) => CountedExercise | undefined;
}

export interface PlanFault {
  /** The same for the same rule in two versions of a plan. */
  key: string;
  /** How far outside the range. */
  off: number;
  /** The number the plan has, as `text` writes it. */
  value: string;
  text: string;
}

export interface PlanCheck {
  faults: PlanFault[];
  /** What was counted, in one paragraph. */
  counted: string;
}

interface Row {
  /** Trained directly: 1 per set. */
  main: readonly GuideMuscle[];
  /** Helping: 0.5 per set. */
  half?: readonly GuideMuscle[];
  side?: "pull" | "press";
}

/** The library's muscle names. Traps, forearms, neck, adductors and the lower back are not counted by the guide. */
const GROUP: Record<string, GuideMuscle> = {
  chest: "chest", lats: "back", "middle back": "back", quadriceps: "quads", hamstrings: "hamstrings", glutes: "glutes", abductors: "glutes",
  shoulders: "side/rear delts", triceps: "triceps", biceps: "biceps", calves: "calves", abdominals: "abs",
};
const groups = (names: readonly string[]) => [...new Set(names.flatMap((m) => GROUP[m.toLowerCase()] ?? []))];

const PRESS: Row = { main: ["chest"], half: ["front delts", "triceps"], side: "press" };

/** The guide's table row for an exercise, found by its muscle and the words in its name; null when it trains nothing the guide counts. */
function rowOf(id: string, e: CountedExercise, primary: readonly string[]): Row | null {
  const has = (words: RegExp) => words.test(e.name.toLowerCase());
  if (has(/good.?morning/) || (has(/dead.?lift/) && has(/romanian|stiff|\brdl\b/))) return { main: ["hamstrings", "glutes"] };
  if (id === "deadlift" || has(/dead.?lift|rack pull/)) return { main: ["hamstrings", "glutes"], half: ["quads", "back"] };
  const main = groups(primary);
  switch (main[0]) {
    case "chest":
      return has(/fl(y|ye|ys|yes|ies)\b|cross.?over|pec.?dec|butterfly|iron cross|pull.?over/) ? { main, side: "press" } : PRESS;
    case "triceps":
      if (has(/bench press/) && !has(/close|narrow|reverse/)) return PRESS;
      return has(/press(es)?\b|\bdips?\b|push.?up/) && !has(/extension|skull|triceps? press|tate/) ? { main, half: ["chest", "front delts"], side: "press" } : { main };
    case "side/rear delts":
      if (has(/press\b|push.?up/)) return { main: ["front delts"], half: ["side/rear delts", "triceps"], side: "press" };
      return { main: has(/front|straight raise/) && has(/raise/) ? ["front delts"] : main };
    case "back":
      if (has(/pull.?up|\bchins?\b|chin.?up|pull.?down|muscle.?up/) && !has(/straight.?arm/)) return { main, half: ["biceps"], side: "pull" };
      return has(/\brows?\b|\bpull\b/) ? { main, half: ["biceps", "side/rear delts"], side: "pull" } : { main };
    case "quads":
      if (has(/extension|nordic|sissy/)) return { main };
      return has(/squat|press|lunge|step.?up/) ? { main, half: ["glutes"] } : withHelpers(main, e);
    case "hamstrings":
      return has(/curl/) ? { main } : withHelpers(main, e);
    case "glutes":
    case "biceps":
    case "calves":
    case "abs":
      return { main };
    default:
      return e.helpers?.length ? withHelpers(main, e) : null;
  }
}

const withHelpers = (main: readonly GuideMuscle[], e: CountedExercise): Row => ({ main, half: groups(e.helpers ?? []).filter((m) => !main.includes(m)) });

/** Close variants, half a set for the lift itself. */
const VARIANT: Record<string, RegExp> = {
  squat: /\b(front|box|paused?|pin|zercher|safety.bar)\b.*squat/,
  bench: /\b(close.grip|wide.grip|paused?|spoto|larsen|board|pin|floor)\b.*\bpress/,
  deadlift: /\b(romanian|stiff.leg|stiff.legged|sumo|deficit|paused?|trap.bar|block)\b.*dead.?lift|rack pull/,
  ohp: /push press|military press/,
};
const BIG_THREE = ["squat", "bench", "deadlift"];

/** Hard sets a week for a trained muscle, and for a main lift. */
const RANGES: Record<Experience, { muscle: [number, number]; lift: [number, number] }> = {
  lt1: { muscle: [8, 12], lift: [3, 6] },
  "1to3": { muscle: [10, 16], lift: [4, 8] },
  "3to5": { muscle: [12, 20], lift: [5, 10] },
  "5plus": { muscle: [12, 20], lift: [5, 10] },
};
const PRIORITY: readonly GuideMuscle[] = ["chest", "back", "quads", "hamstrings"];
/** Move the main lifts too. */
const STRENGTH: readonly GuideMuscle[] = ["glutes", "triceps"];
const LEAST = 4;
const LEAST_STRENGTH = 5;
const SESSION_MOST = 11;
const WARM_UP_MIN = 9;
const SET_SECONDS = 40;

const workSets = (e: PlanExercise) => e.sets.filter(isWorkSet);
/** 0 to 4 reps in reserve; a set without a target counts. */
const hardSets = (e: PlanExercise) => workSets(e).filter((s) => (s.rir ?? 0) <= LEAST).length;
const n = (v: number) => String(Math.round(v * 10) / 10);

/** About how long a session takes, in minutes: the warm-up, whose sets are in its time, then every work set with its rest. */
export function sessionMinutes(session: PlanSession, lookup: ExerciseLookup): number {
  const seconds = session.exercises.reduce((sum, x) => sum + workSets(x).length * ((x.rest ?? lookup(x.exerciseId)?.rest ?? 90) + SET_SECONDS), 0);
  return Math.round(WARM_UP_MIN + seconds / 60);
}

/** The plan's sets, main lifts, minutes and balance by the guide, and where they leave its ranges. */
export function checkPlan(p: PlanCheckInput): PlanCheck {
  const faults: PlanFault[] = [];
  const outside = (key: string, value: number, [low, high]: readonly [number, number], text: (wants: string) => string) => {
    const wants = high === Infinity ? `at least ${low}` : low === -Infinity ? `at most ${high}` : `${low} to ${high}`;
    if (value < low) faults.push({ key: `${key}:low`, off: low - value, value: n(value), text: text(wants) });
    if (value > high) faults.push({ key: `${key}:high`, off: value - high, value: n(value), text: text(wants) });
  };

  // Two sessions on three days: each comes round one and a half times a week.
  const trained = p.sessions.filter((s) => s.exercises.length);
  const perWeek = p.trainingDays.length && trained.length ? p.trainingDays.length / trained.length : 1;
  const week = Object.fromEntries(GUIDE_MUSCLES.map((m) => [m, 0])) as Record<GuideMuscle, number>;
  const sides = { pull: 0, press: 0 };
  const strength = p.goal !== "hypertrophy";
  const lifts = new Map(strength ? (p.mainLifts.length ? p.mainLifts : BIG_THREE).map((id) => [id, { sets: 0, days: 0 }]) : []);
  const unknown = new Set<string>();
  const minutes: string[] = [];

  for (const s of trained) {
    const here = new Map<GuideMuscle, number>();
    const liftsHere = new Set<string>();
    for (const x of s.exercises) {
      const e = p.lookup(x.exerciseId);
      const sets = hardSets(x);
      const primary = primaryMuscles(x.exerciseId, p.lookup);
      if (!e || !primary.length) unknown.add(e?.name ?? x.exerciseId);
      const row = e && primary.length ? rowOf(x.exerciseId, e, primary) : null;
      for (const m of row?.main ?? []) here.set(m, (here.get(m) ?? 0) + sets);
      for (const m of row?.half ?? []) here.set(m, (here.get(m) ?? 0) + sets / 2);
      if (row?.side) sides[row.side] += sets * perWeek;
      for (const [id, lift] of lifts) {
        const counts = x.exerciseId === id ? 1 : e && VARIANT[id]?.test(e.name.toLowerCase()) ? 0.5 : 0;
        if (!counts || !sets) continue;
        lift.sets += sets * counts * perWeek;
        liftsHere.add(id);
      }
    }
    for (const id of liftsHere) lifts.get(id)!.days += perWeek;
    for (const [m, sets] of here) {
      week[m] += sets * perWeek;
      outside(`session:${s.id}:${m}`, sets, [-Infinity, SESSION_MOST], (wants) => `${s.name}: ${m} ${n(sets)} sets in one session, the guide wants ${wants}`);
    }
    const min = sessionMinutes(s, p.lookup);
    minutes.push(`${s.name} ${min}`);
    if (p.minutes !== null) outside(`minutes:${s.id}`, min, [-Infinity, p.minutes], (wants) => `${s.name}: ${min} minutes, the lifter wants ${wants}`);
  }

  const range = RANGES[p.experience ?? "1to3"];
  for (const m of GUIDE_MUSCLES) {
    const wants: [number, number] =
      PRIORITY.includes(m) ? [p.goal === "strength" ? LEAST_STRENGTH : range.muscle[0], range.muscle[1]]
      : [p.goal === "strength" && STRENGTH.includes(m) ? LEAST_STRENGTH : LEAST, Infinity];
    outside(`week:${m}`, week[m], wants, (w) => `${m}: ${n(week[m])} sets a week, the guide wants ${w}`);
  }
  for (const [id, { sets, days }] of lifts) {
    const name = p.lookup(id)?.name ?? id;
    outside(`lift:${id}`, sets, range.lift, (w) => `${name} as a main lift: ${n(sets)} sets a week with its variants at half, the guide wants ${w}`);
    outside(`days:${id}`, days, [2, Infinity], (w) => `${name} as a main lift: on ${n(days)} days a week, the guide wants ${w}`);
  }
  outside("balance", sides.pull, [sides.press, Infinity], () => `pulling ${n(sides.pull)} sets a week, less than pressing with ${n(sides.press)}`);

  const counted = [
    `Sets a week: ${GUIDE_MUSCLES.map((m) => `${m} ${n(week[m])}`).join(", ")}.`,
    lifts.size ? `Main lifts: ${[...lifts].map(([id, l]) => `${id} ${n(l.sets)} sets on ${n(l.days)} days`).join(", ")}.` : "",
    `Pulling ${n(sides.pull)}, pressing ${n(sides.press)}.`,
    `Minutes: ${minutes.join(", ")}.`,
    unknown.size ? `Not counted, no muscles known: ${[...unknown].join(", ")}.` : "",
  ].filter(Boolean).join(" ");
  return { faults, counted };
}

/** The faults whose number the text does not give. */
export const faultsNotIn = (text: string, faults: readonly PlanFault[]): PlanFault[] =>
  faults.filter((f) => !new RegExp(`(?<!\\d|\\d[.,])${f.value.replace(".", "[.,]")}(?!\\d|[.,]\\d)`).test(text));

/** What a change made worse: faults the plan did not have before, and old ones that grew. */
export function newFaults(before: PlanCheck, after: PlanCheck): PlanFault[] {
  const old = new Map(before.faults.map((f) => [f.key, f.off]));
  return after.faults.filter((f) => f.off > (old.get(f.key) ?? 0) + 1e-9);
}
