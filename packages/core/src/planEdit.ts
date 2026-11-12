import { setBlockWeeks, strengthCycle } from "./blocks";
import type { Plan, PlanExercise, PlanSession, PlanSet } from "./plan";

// Pure edits for the plan builders on both apps. Each returns a new plan; ids come from the app.

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export function newPlan(id: string, sessionId: string, now: string): Plan {
  return { id, name: "My plan", trainingDays: [], active: false, updatedAt: now, sessions: [newSession(sessionId, "Day A")] };
}

export const newSession = (id: string, name: string): PlanSession => ({ id, name, exercises: [] });

/** Next free "Day X" name for a new session. */
export function sessionName(plan: Plan): string {
  for (let i = 0; ; i++) {
    const name = `Day ${String.fromCharCode(65 + (i % 26))}${i >= 26 ? Math.floor(i / 26) + 1 : ""}`;
    if (!plan.sessions.some((s) => s.name === name)) return name;
  }
}

/** Add the default strength cycle; it starts now, so earlier workouts don't count toward it. */
export const addStrengthCycle = (plan: Plan, newId: () => string, now: string): Plan => ({ ...plan, blocks: strengthCycle(newId), cycleStart: now });

/** Keeps the keys, empty, so the removal syncs instead of looking like a plan that never had a cycle. */
export const removeCycle = (plan: Plan): Plan => ({ ...plan, blocks: [], cycleStart: undefined });

/** Back to week 1 of the cycle. */
export const restartCycle = (plan: Plan, now: string): Plan => ({ ...plan, cycleStart: now });

export const setPlanBlockWeeks = (plan: Plan, blockId: string, weeks: number): Plan => ({ ...plan, blocks: setBlockWeeks(plan.blocks ?? [], blockId, weeks) });

/** A plan session or a workout: both hold a list of exercises with their sets. */
type HasExercises = { exercises: PlanExercise[] };

export const DEFAULT_SETS: PlanSet[] = [{ reps: 5 }, { reps: 5 }, { reps: 5 }];

export function toggleDay(plan: Plan, day: number): Plan {
  const days = plan.trainingDays.includes(day) ? plan.trainingDays.filter((d) => d !== day) : [...plan.trainingDays, day];
  return { ...plan, trainingDays: days.sort((a, b) => a - b) };
}

export function updateSession(plan: Plan, id: string, fn: (s: PlanSession) => PlanSession): Plan {
  return { ...plan, sessions: plan.sessions.map((s) => (s.id === id ? fn(s) : s)) };
}

export const removeSession = (plan: Plan, id: string): Plan => ({ ...plan, sessions: plan.sessions.filter((s) => s.id !== id) });

/** Swap an item with its neighbour; out-of-range moves are no-ops. */
export function move<T>(list: readonly T[], index: number, by: -1 | 1): T[] {
  const to = index + by;
  if (to < 0 || to >= list.length) return [...list];
  const out = [...list];
  [out[index], out[to]] = [out[to]!, out[index]!];
  return out;
}

export const addExercise = <T extends HasExercises>(s: T, exerciseId: string): T => ({
  ...s,
  exercises: [...s.exercises, { exerciseId, sets: DEFAULT_SETS.map((x) => ({ ...x })) }],
});

export function updateExercise<T extends HasExercises>(s: T, index: number, fn: (e: PlanExercise) => PlanExercise): T {
  return { ...s, exercises: s.exercises.map((e, i) => (i === index ? fn(e) : e)) };
}

export const removeExercise = <T extends HasExercises>(s: T, index: number): T => ({ ...s, exercises: s.exercises.filter((_, i) => i !== index) });

/** New set copies the last one as a normal set, the usual case for straight sets. */
export function addSet(e: PlanExercise): PlanExercise {
  const { kind: _, ...last } = e.sets[e.sets.length - 1] ?? { reps: 5 };
  return { ...e, sets: [...e.sets, last] };
}

export const updateSet = (e: PlanExercise, index: number, patch: Partial<PlanSet>): PlanExercise => ({
  ...e,
  sets: e.sets.map((x, i) => (i === index ? clean({ ...x, ...patch }) : x)),
});

export const removeSet = (e: PlanExercise, index: number): PlanExercise => ({ ...e, sets: e.sets.filter((_, i) => i !== index) });

/** Drop cleared optional fields so the jsonb stays tidy. */
function clean(s: PlanSet): PlanSet {
  const out: PlanSet = { reps: s.reps };
  if (s.weight !== undefined) out.weight = s.weight;
  if (s.rir !== undefined) out.rir = s.rir;
  if (s.kind && s.kind !== "normal") out.kind = s.kind;
  return out;
}

/** Make one plan active and every other one inactive. */
export const activate = (plans: readonly Plan[], id: string): Plan[] => plans.map((p) => ({ ...p, active: p.id === id }));

/** "3 × 5 · 2 × 3" style summary of an exercise's sets. */
export function setsSummary(sets: readonly PlanSet[]): string {
  const groups: [number, number][] = [];
  for (const s of sets) {
    const last = groups[groups.length - 1];
    if (last && last[1] === s.reps) last[0]++;
    else groups.push([1, s.reps]);
  }
  return groups.map(([n, r]) => `${n} × ${r}`).join(" · ");
}
