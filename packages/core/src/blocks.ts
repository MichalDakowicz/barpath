import { e1rm, loadFor } from "./e1rm";
import { exerciseById } from "./exercises";
import { roundToPlates, STANDARD_PLATES, type PlateStock } from "./plates";
import type { Plan, PlanExercise, PlanSession, PlanSet, Workout } from "./plan";

// Strength blocks: the plan's sessions are the weekly template, and each week of the cycle
// changes their sets, reps, RIR and loads by fixed rules. Nothing here is stored per week.

export type BlockKind = "accumulation" | "deload" | "intensification" | "realization" | "test";

export interface PlanBlock {
  id: string;
  kind: BlockKind;
  weeks: number;
}

export const BLOCK_WEEKS_MIN = 1;
export const BLOCK_WEEKS_MAX = 8;

export const BLOCK_LABEL: Record<BlockKind, string> = {
  accumulation: "Accumulation",
  deload: "Deload",
  intensification: "Intensification",
  realization: "Realization",
  test: "Test",
};

export const STRENGTH_CYCLE: readonly { kind: BlockKind; weeks: number }[] = [
  { kind: "accumulation", weeks: 4 },
  { kind: "deload", weeks: 1 },
  { kind: "intensification", weeks: 3 },
  { kind: "realization", weeks: 1 },
  { kind: "test", weeks: 1 },
  { kind: "deload", weeks: 1 },
];

export const strengthCycle = (newId: () => string): PlanBlock[] => STRENGTH_CYCLE.map((b) => ({ ...b, id: newId() }));

export const isBlockKind = (v: unknown): v is BlockKind => typeof v === "string" && Object.hasOwn(BLOCK_LABEL, v);

export const clampWeeks = (weeks: number) => Math.min(BLOCK_WEEKS_MAX, Math.max(BLOCK_WEEKS_MIN, Math.round(weeks)));

export const setBlockWeeks = (blocks: readonly PlanBlock[], id: string, weeks: number): PlanBlock[] =>
  blocks.map((b) => (b.id === id ? { ...b, weeks: clampWeeks(weeks) } : b));

export const cycleWeeks = (blocks: readonly PlanBlock[]) => blocks.reduce((n, b) => n + b.weeks, 0);

export interface BlockWeek {
  blockIndex: number;
  block: PlanBlock;
  /** 0-based week within the block. */
  week: number;
}

/** The block and week at a 0-based week of the cycle (wraps past the end); null without blocks. */
export function weekAt(blocks: readonly PlanBlock[], cycleWeek: number): BlockWeek | null {
  const total = cycleWeeks(blocks);
  if (total <= 0) return null;
  let left = ((cycleWeek % total) + total) % total;
  for (const [blockIndex, block] of blocks.entries()) {
    if (left < block.weeks) return { blockIndex, block, week: left };
    left -= block.weeks;
  }
  return null;
}

export interface CyclePosition extends BlockWeek {
  /** Length of the current block in weeks. */
  weeks: number;
  /** 0-based week of the cycle. */
  cycleWeek: number;
  totalWeeks: number;
  /** 1-based; the cycle repeats after its last block. */
  cycle: number;
}

/** Where the next session falls in the plan's cycle; null when the plan has no blocks. */
export function cyclePosition(plan: Plan, workouts: readonly Workout[]): CyclePosition | null {
  const blocks = plan.blocks ?? [];
  const totalWeeks = cycleWeeks(blocks);
  if (totalWeeks <= 0) return null;
  const from = plan.cycleStart ? Date.parse(plan.cycleStart) : -Infinity;
  const done = workouts.filter((w) => w.planId === plan.id && w.endedAt && Date.parse(w.startedAt) >= from).length;
  const perWeek = Math.max(1, plan.trainingDays.length || plan.sessions.length);
  const weeksDone = Math.floor(done / perWeek);
  const at = weekAt(blocks, weeksDone);
  if (!at) return null;
  return { ...at, weeks: at.block.weeks, cycleWeek: weeksDone % totalWeeks, totalWeeks, cycle: Math.floor(weeksDone / totalWeeks) + 1 };
}

/** Rounds a load for an exercise to what can be loaded. */
export type Round = (exerciseId: string, kg: number) => number;
const nearest: Round = (_id, kg) => Math.round(kg / 2.5) * 2.5;

/** Barbell lifts snap to what the bar and plates can build; everything else to 2.5 kg. */
export const plateRound =
  (bar = 20, stock: readonly PlateStock[] = STANDARD_PLATES): Round =>
  (id, kg) =>
    exerciseById(id)?.barbell ? roundToPlates(kg, bar, stock) : nearest(id, kg);

const isNormal = (s: PlanSet) => s.kind === undefined || s.kind === "normal";
const hasLoad = (s: PlanSet) => s.weight !== undefined && s.weight > 0;
const baseRir = (s: PlanSet) => s.rir ?? 2;
const countNormal = (e: PlanExercise) => e.sets.filter(isNormal).length;
/** Cut RIR by `by`, but not below 1 (a set that already starts below that stays put). */
const lowerRir = (base: number, by: number) => Math.max(Math.min(base, 1), base - by);
/** One set fewer, but never under 2 (a single set stays single). */
const trim = (n: number) => (n < 2 ? n : Math.max(2, n - 1));

/** The same set at new reps and RIR: the load follows from the e1RM the template implies. */
function reload(s: PlanSet, reps: number, rir: number, id: string, round: Round): PlanSet {
  const unchanged = reps === s.reps && rir === baseRir(s);
  const out: PlanSet = { ...s, reps, rir };
  if (unchanged && s.rir === undefined) delete out.rir;
  if (!unchanged && hasLoad(s)) out.weight = round(id, loadFor(e1rm(s.weight!, s.reps, 10 - baseRir(s)), reps, rir));
  return out;
}

/**
 * Rebuild an exercise's normal sets as `made`, in the place of the template's normal sets;
 * warm-up, drop, failure and cool-down sets keep their positions.
 */
function remake(e: PlanExercise, made: PlanSet[]): PlanExercise {
  const total = countNormal(e);
  const out: PlanSet[] = [];
  let seen = 0;
  for (const s of e.sets) {
    if (!isNormal(s)) out.push(s);
    else {
      if (seen < made.length) out.push(made[seen]!);
      if (++seen === total) out.push(...made.slice(seen));
    }
  }
  return { ...e, sets: out };
}

/** Straight sets: the first `sets` normal sets, each changed. */
const straight = (e: PlanExercise, sets: number, change: (s: PlanSet) => PlanSet) => remake(e, e.sets.filter(isNormal).slice(0, sets).map(change));

function deload(e: PlanExercise, round: Round): PlanExercise {
  const n = countNormal(e);
  return straight(e, Math.max(1, Math.ceil(n / 2)), (s) => ({
    ...s,
    rir: Math.min(10, baseRir(s) + 2),
    ...(hasLoad(s) && { weight: round(e.exerciseId, s.weight! * 0.9) }),
  }));
}

/** Opener, second and PR attempt of a max day, as in the PR attempt plan: about 91%, 98% and 102% of the e1RM. */
const LADDER = [
  { pct: 0.91, rir: 2 },
  { pct: 0.98, rir: 1 },
  { pct: 1.02, rir: 0 },
];

function maxDay(e: PlanExercise, round: Round): PlanExercise {
  const best = Math.max(0, ...e.sets.filter((s) => isNormal(s) && hasLoad(s)).map((s) => e1rm(s.weight!, s.reps, 10 - baseRir(s))));
  return remake(e, LADDER.map(({ pct, rir }): PlanSet => ({ reps: 1, rir, ...(best > 0 && { weight: round(e.exerciseId, best * pct) }) })));
}

/** The test week's max-day lift: the first with a loaded normal set, else the first with any normal set. */
function maxDayLift(session: PlanSession): number {
  const loaded = session.exercises.findIndex((e) => e.sets.some((s) => isNormal(s) && hasLoad(s)));
  return loaded >= 0 ? loaded : session.exercises.findIndex((e) => countNormal(e) > 0);
}

/** The session as it is trained in `week` (0-based) of a block of this kind; sets of other kinds are untouched. */
export function prescribe(session: PlanSession, kind: BlockKind, week: number, round: Round = nearest): PlanSession {
  if (kind === "accumulation" && week === 0) return session;
  const testAt = kind === "test" ? maxDayLift(session) : -1;
  const exercises = session.exercises.map((e, i): PlanExercise => {
    const id = e.exerciseId;
    const n = countNormal(e);
    if (!n) return e;
    switch (kind) {
      case "accumulation":
        return straight(e, n, (s) => reload(s, s.reps, lowerRir(baseRir(s), Math.floor(week / 2)), id, round));
      case "intensification":
        return straight(e, trim(n), (s) => reload(s, Math.min(s.reps, Math.max(2, s.reps - 2)), lowerRir(baseRir(s), week >= 1 ? 1 : 0), id, round));
      case "realization":
        return straight(e, trim(n), (s) => reload(s, Math.min(s.reps, 2), 1, id, round));
      case "test":
        return i === testAt ? maxDay(e, round) : deload(e, round);
      case "deload":
        return deload(e, round);
    }
  });
  return { ...session, exercises };
}

/** The session to train next: the plan's template, or that template at the plan's current week of the cycle. */
export function prescribedSession(plan: Plan, session: PlanSession, workouts: readonly Workout[], round?: Round): PlanSession {
  const at = cyclePosition(plan, workouts);
  return at ? prescribe(session, at.block.kind, at.week, round) : session;
}
