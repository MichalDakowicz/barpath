import type { Gym } from "../gym";
import type { Goal } from "../profile";
import { plateMath, STANDARD_PLATES } from "../plates";
import { loadFor } from "../e1rm";
import { exerciseById } from "../exercises";
import type { Plan, PlanExercise, PlanSession, PlanSet } from "../plan";
import { BLOCK_LABEL, strengthCycle, type PlanBlock } from "../blocks";

// A first plan, built by code: split by days per week, exercises by movement slot from what the
// gym has and the lifter does not avoid, main-lift loads from their e1RM. The coach explains it
// and proposes it; the lifter accepts it like any other change.

type Need = "barbell" | "dumbbells" | "cables" | "machines" | "kettlebells" | "pullup_bar" | "dip_bars";

interface Choice {
  id: string;
  needs: Need[];
}

const c = (id: string, ...needs: Need[]): Choice => ({ id, needs });

/** Candidates per slot, best first; the first one the gym supports (and the lifter allows) wins. */
const SLOTS = {
  squat: [c("squat", "barbell"), c("leg_press", "machines"), c("goblet_squat", "kettlebells"), c("dumbbell_lunges", "dumbbells")],
  hpush: [c("bench", "barbell"), c("dumbbell_bench_press", "dumbbells"), c("pushups")],
  hinge: [c("deadlift", "barbell"), c("romanian_deadlift", "barbell"), c("lying_leg_curls", "machines")],
  vpush: [c("ohp", "barbell"), c("dumbbell_shoulder_press", "dumbbells")],
  hpull: [c("row", "barbell"), c("seated_cable_rows", "cables"), c("one-arm_dumbbell_row", "dumbbells")],
  vpull: [c("pullup", "pullup_bar"), c("chin-up", "pullup_bar")],
  quads: [c("leg_press", "machines"), c("dumbbell_lunges", "dumbbells"), c("goblet_squat", "kettlebells")],
  hams: [c("romanian_deadlift", "barbell"), c("lying_leg_curls", "machines")],
  chest: [c("incline_dumbbell_press", "dumbbells"), c("cable_crossover", "cables"), c("pushups")],
  back: [c("seated_cable_rows", "cables"), c("one-arm_dumbbell_row", "dumbbells"), c("chin-up", "pullup_bar")],
  delts: [c("side_lateral_raise", "dumbbells"), c("face_pull", "cables")],
  triceps: [c("triceps_pushdown", "cables"), c("dips_-_triceps_version", "dip_bars")],
  biceps: [c("hammer_curls", "dumbbells"), c("barbell_curl", "barbell")],
  calves: [c("standing_calf_raises", "machines")],
  core: [c("plank")],
} satisfies Record<string, Choice[]>;

type Slot = keyof typeof SLOTS;

const SLOT_WORDS: Record<Slot, string> = {
  squat: "squat",
  hpush: "horizontal push",
  hinge: "hinge",
  vpush: "vertical push",
  hpull: "horizontal pull",
  vpull: "vertical pull",
  quads: "quads",
  hams: "hamstrings",
  chest: "chest",
  back: "back",
  delts: "shoulders",
  triceps: "triceps",
  biceps: "biceps",
  calves: "calves",
  core: "core",
};

const nameOf = (id: string) => exerciseById(id)?.name ?? id.replace(/[_-]+/g, " ");

/** Loaded with plates: their weights round to what the gym can build. */
const BARBELL = new Set(Object.values(SLOTS).flat().filter((ch) => ch.needs.includes("barbell")).map((ch) => ch.id));

/** The lifts whose loads come from an e1RM (the rest are prefilled from what was done last time). */
const MAIN: Slot[] = ["squat", "hpush", "hinge", "vpush", "hpull", "vpull"];

interface Day {
  name: string;
  /** Slots in order; the first is the day's main lift. */
  slots: Slot[];
}

const FULL_A: Day = { name: "Full body A", slots: ["squat", "hpush", "hpull", "triceps", "core"] };
const FULL_B: Day = { name: "Full body B", slots: ["hinge", "vpush", "vpull", "biceps", "calves"] };
const FULL_C: Day = { name: "Full body C", slots: ["squat", "hpush", "hpull", "delts", "hams"] };
const UPPER_A: Day = { name: "Upper A", slots: ["hpush", "hpull", "vpush", "vpull", "triceps", "biceps"] };
const LOWER_A: Day = { name: "Lower A", slots: ["squat", "hinge", "quads", "calves", "core"] };
const UPPER_B: Day = { name: "Upper B", slots: ["vpush", "vpull", "hpush", "hpull", "delts", "biceps"] };
const LOWER_B: Day = { name: "Lower B", slots: ["hinge", "squat", "hams", "calves", "core"] };
const PUSH: Day = { name: "Push", slots: ["hpush", "vpush", "chest", "delts", "triceps"] };
const PULL: Day = { name: "Pull", slots: ["hpull", "vpull", "back", "biceps", "core"] };
const LEGS: Day = { name: "Legs", slots: ["squat", "hinge", "quads", "hams", "calves"] };

const SPLITS: Record<number, { days: Day[]; weekdays: number[] }> = {
  2: { days: [FULL_A, FULL_B], weekdays: [1, 4] },
  3: { days: [FULL_A, FULL_B, FULL_C], weekdays: [1, 3, 5] },
  4: { days: [UPPER_A, LOWER_A, UPPER_B, LOWER_B], weekdays: [1, 2, 4, 5] },
  5: { days: [UPPER_A, LOWER_A, PUSH, PULL, LEGS], weekdays: [1, 2, 4, 5, 6] },
  6: { days: [PUSH, PULL, LEGS, { ...PUSH, name: "Push 2" }, { ...PULL, name: "Pull 2" }, { ...LEGS, name: "Legs 2" }], weekdays: [1, 2, 3, 4, 5, 6] },
};

/** Whether an exercise id is one of the main lifts that get loads from an e1RM. */
export const isMainLift = (id: string) => MAIN.some((m) => SLOTS[m].some((ch) => ch.id === id));

const BODYWEIGHT = new Set(["pullup", "chin-up", "pushups"]);

/** A main lift that is loaded with weight; bodyweight ones have no e1RM to calibrate. */
export const isLoadedMainLift = (id: string) => isMainLift(id) && !BODYWEIGHT.has(id);

const SESSION_CAP: Record<number, number> = { 45: 4, 60: 5, 90: 6 };

export const MIN_DAYS = 2;
export const MAX_DAYS = 6;

interface Scheme {
  mainSets: number;
  mainReps: number;
  mainRir: number;
  secondSets: number;
  secondReps: number;
  accSets: number;
  accReps: number;
  accRir: number;
}

const SCHEMES: Record<Goal, Scheme> = {
  strength: { mainSets: 4, mainReps: 4, mainRir: 2, secondSets: 3, secondReps: 6, accSets: 3, accReps: 10, accRir: 2 },
  hypertrophy: { mainSets: 3, mainReps: 8, mainRir: 2, secondSets: 3, secondReps: 10, accSets: 3, accReps: 12, accRir: 1 },
  hybrid: { mainSets: 4, mainReps: 5, mainRir: 2, secondSets: 3, secondReps: 8, accSets: 3, accReps: 10, accRir: 2 },
};

export interface GenerateInput {
  goal: Goal;
  /** From canBeUnder18: the plan then has no strength cycle, because that ends in a max test. */
  under18: boolean;
  daysPerWeek: number;
  /** The active gym; null: assume a full commercial gym. */
  gym: Gym | null;
  /** Bar weight and plates when there is no gym. */
  bar?: number;
  /** Best e1RM per exercise id, kg. */
  e1rms: Readonly<Record<string, number>>;
  /** Exercise ids the lifter avoids. */
  avoid: ReadonlySet<string>;
  /** Exercise ids the lifter likes: chosen first when a slot has several. */
  liked?: ReadonlySet<string>;
  /** Longest session the lifter wants; caps the exercises per session. Omitted: no cap. */
  sessionMinutes?: number;
  /** Strength priority lifts: kept when a session is trimmed to fit the time. */
  priority?: readonly string[];
  newId: () => string;
  name?: string;
}

export interface GeneratedPlan {
  name: string;
  trainingDays: number[];
  sessions: PlanSession[];
  /** A strength cycle over the sessions; empty for size plans and for a lifter who can be under 18. */
  blocks: PlanBlock[];
  /** Plain-language assumptions and gaps, for the coach to tell the lifter. */
  notes: string[];
}

function supports(gym: Gym | null, need: Need): boolean {
  if (!gym) return need !== "kettlebells";
  switch (need) {
    case "barbell":
      return gym.bars.length > 0 && gym.plates.length > 0;
    case "dumbbells":
      return gym.dumbbells !== null;
    default:
      return gym.equipment.includes(need);
  }
}

/** Plan for N training days a week, or an error message when the request is outside what this builds. */
export function generatePlan(input: GenerateInput): GeneratedPlan | { error: string } {
  const split = SPLITS[input.daysPerWeek];
  if (!Number.isInteger(input.daysPerWeek) || !split) return { error: `days per week must be a whole number from ${MIN_DAYS} to ${MAX_DAYS}` };
  const scheme = SCHEMES[input.goal];
  const bar = input.gym?.bars[0] ?? input.bar ?? 20;
  const plates = input.gym?.plates ?? STANDARD_PLATES;
  const notes: string[] = [];
  const missing = new Set<Slot>();

  const pick = (slot: Slot, used: Set<string>): Choice | null => {
    const ok = SLOTS[slot].filter((ch) => !input.avoid.has(ch.id) && !used.has(ch.id) && ch.needs.every((n) => supports(input.gym, n)));
    return ok.find((ch) => input.liked?.has(ch.id)) ?? ok[0] ?? null;
  };

  const loadOf = (id: string, reps: number, rir: number): number | undefined => {
    const e = input.e1rms[id];
    if (!e) return undefined;
    const raw = loadFor(e, reps, rir);
    return BARBELL.has(id) ? plateMath(raw, bar, plates).total : Math.round(raw / 2.5) * 2.5;
  };

  const sets = (n: number, reps: number, rir: number, weight?: number): PlanSet[] =>
    Array.from({ length: n }, () => ({ reps, rir, ...(weight !== undefined && { weight }) }));

  let trimmed = false;
  const sessions = split.days.map((day): PlanSession => {
    const used = new Set<string>();
    const exercises: PlanExercise[] = [];
    day.slots.forEach((slot, i) => {
      const ch = pick(slot, used);
      if (!ch) return void missing.add(slot);
      used.add(ch.id);
      const main = MAIN.includes(slot);
      const first = i === 0;
      const [n, reps, rir] = !main ? [scheme.accSets, scheme.accReps, scheme.accRir] : first ? [scheme.mainSets, scheme.mainReps, scheme.mainRir] : [scheme.secondSets, scheme.secondReps, scheme.mainRir];
      exercises.push({ exerciseId: ch.id, sets: sets(n, reps, rir, main ? loadOf(ch.id, reps, rir) : undefined) });
    });
    const cap = SESSION_CAP[input.sessionMinutes ?? 0];
    while (cap !== undefined && exercises.length > cap) {
      let drop = exercises.length - 1;
      while (drop > 0 && input.priority?.includes(exercises[drop]!.exerciseId)) drop--;
      if (drop === 0) break;
      exercises.splice(drop, 1);
      trimmed = true;
    }
    return { id: input.newId(), name: day.name, exercises };
  });

  if (missing.size) notes.push(`The gym has nothing for: ${[...missing].map((m) => SLOT_WORDS[m]).join(", ")}. Those slots are left out.`);
  const unloaded = new Set(sessions.flatMap((s) => s.exercises.map((e) => e.exerciseId)).filter((id) => isLoadedMainLift(id) && !input.e1rms[id]));
  if (unloaded.size) notes.push(`No e1RM yet for ${[...unloaded].map(nameOf).join(", ")}: weights are blank and fill in from what you lift first.`);
  if (trimmed) notes.push(`Sessions are trimmed to fit about ${input.sessionMinutes} minutes: the last accessories are left out.`);
  notes.push(`Loads start at about RIR ${scheme.mainRir} (two reps in reserve) from your e1RMs and are rounded to your plates.`);

  const cycle = input.goal !== "hypertrophy";
  const blocks = cycle && !input.under18 ? strengthCycle(input.newId) : [];
  if (cycle && input.under18) notes.push("Going by your birth year you may be under 18, so this plan has no strength cycle and no max test: the same sessions come every week.");
  if (blocks.length) {
    const weeks = blocks.reduce((n, b) => n + b.weeks, 0);
    notes.push(`Runs a strength cycle of ${weeks} weeks (${blocks.map((b) => `${BLOCK_LABEL[b.kind].toLowerCase()} ${b.weeks}`).join(", ")}). The sessions are the template; each week's sets, reps, RIR and loads come from the block, and the test week is a max day for the main lift.`);
  }

  const label = { strength: "Strength", hypertrophy: "Size", hybrid: "Hybrid" }[input.goal];
  return { name: input.name?.trim().slice(0, 80) || `${label} ${input.daysPerWeek} days`, trainingDays: split.weekdays, sessions, blocks, notes };
}

/** A generated plan as a Plan row the apps can save (inactive; accepting activates it). A cycle starts now. */
export const toPlan = (g: GeneratedPlan, id: string, now: string): Plan => ({
  id,
  name: g.name,
  trainingDays: g.trainingDays,
  active: false,
  sessions: g.sessions,
  updatedAt: now,
  ...(g.blocks.length ? { blocks: g.blocks, cycleStart: now } : {}),
});
