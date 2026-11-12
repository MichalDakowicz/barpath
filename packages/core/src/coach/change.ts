import type { PlanSession, PlanSet } from "../plan";
import { SET_KINDS } from "../setKind";
import { BLOCK_WEEKS_MAX, BLOCK_WEEKS_MIN, isBlockKind, type PlanBlock } from "../blocks";

const KINDS: string[] = SET_KINDS.map((k) => k.kind);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const optNum = (v: unknown, min: number, max: number) => v === undefined || (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max);

export const MAX_SESSIONS = 14;
export const MAX_EXERCISES = 20;
export const MAX_SETS = 20;
const MAX_BLOCKS = 12;

/**
 * Checks plan sessions the coach proposed and returns them cleaned (unknown fields dropped), or
 * the first problem as a message the model can act on. Exercise ids are checked against the
 * library by the caller; this checks shape and ranges.
 */
export function parseSessions(input: unknown): { sessions: PlanSession[] } | { error: string } {
  if (!Array.isArray(input) || input.length < 1 || input.length > MAX_SESSIONS) return { error: `sessions must be a list of 1 to ${MAX_SESSIONS}` };
  const sessions: PlanSession[] = [];
  for (const [i, s] of input.entries()) {
    const at = `sessions[${i}]`;
    if (!isObj(s) || typeof s.id !== "string" || !s.id || typeof s.name !== "string" || !s.name.trim() || s.name.length > 60) return { error: `${at} needs an id and a name (up to 60 characters)` };
    if (!Array.isArray(s.exercises) || s.exercises.length > MAX_EXERCISES) return { error: `${at}.exercises must be a list of up to ${MAX_EXERCISES}` };
    const exercises: PlanSession["exercises"] = [];
    for (const [j, e] of s.exercises.entries()) {
      const eat = `${at}.exercises[${j}]`;
      if (!isObj(e) || typeof e.exerciseId !== "string" || !e.exerciseId) return { error: `${eat} needs an exerciseId` };
      if (!Array.isArray(e.sets) || e.sets.length < 1 || e.sets.length > MAX_SETS) return { error: `${eat}.sets must be a list of 1 to ${MAX_SETS}` };
      if (!optNum(e.rest, 0, 900)) return { error: `${eat}.rest must be 0 to 900 seconds` };
      const sets: PlanSet[] = [];
      for (const [k, t] of e.sets.entries()) {
        const sat = `${eat}.sets[${k}]`;
        if (!isObj(t) || typeof t.reps !== "number" || !Number.isInteger(t.reps) || t.reps < 1 || t.reps > 100) return { error: `${sat}.reps must be a whole number from 1 to 100` };
        if (!optNum(t.weight, 0, 1000)) return { error: `${sat}.weight must be 0 to 1000 kg` };
        if (!optNum(t.rir, 0, 10)) return { error: `${sat}.rir must be 0 to 10` };
        if (t.kind !== undefined && !KINDS.includes(t.kind as string)) return { error: `${sat}.kind must be one of ${KINDS.join(", ")}` };
        const set: PlanSet = { reps: t.reps };
        if (t.weight !== undefined) set.weight = t.weight as number;
        if (t.rir !== undefined) set.rir = t.rir as number;
        if (t.kind !== undefined && t.kind !== "normal") set.kind = t.kind as PlanSet["kind"];
        sets.push(set);
      }
      exercises.push({ exerciseId: e.exerciseId, sets, ...(e.rest !== undefined && { rest: e.rest as number }) });
    }
    sessions.push({ id: s.id, name: s.name.trim(), exercises });
  }
  if (new Set(sessions.map((s) => s.id)).size !== sessions.length) return { error: "session ids must be unique" };
  return { sessions };
}

/** A whole new plan the coach proposed (a plan change with no `planId`; its `before` is `{ activePlanId }`, the plan to bring back on undo): its name, days and sessions. */
export interface NewPlanDraft {
  name: string;
  trainingDays: number[];
  sessions: PlanSession[];
  /** Empty for changes proposed before blocks existed, and for size plans. */
  blocks: PlanBlock[];
}

/** The blocks of a proposed plan; anything malformed means no blocks rather than a rejected plan. */
function parseBlocks(input: unknown): PlanBlock[] {
  if (!Array.isArray(input) || input.length > MAX_BLOCKS) return [];
  const ok = input.every((b) => isObj(b) && typeof b.id === "string" && !!b.id && isBlockKind(b.kind) && Number.isInteger(b.weeks) && (b.weeks as number) >= BLOCK_WEEKS_MIN && (b.weeks as number) <= BLOCK_WEEKS_MAX);
  if (!ok || new Set(input.map((b) => b.id)).size !== input.length) return [];
  return input.map((b) => ({ id: b.id, kind: b.kind, weeks: b.weeks }));
}

export function newPlanOf(after: unknown): NewPlanDraft | null {
  if (!isObj(after) || typeof after.name !== "string" || !Array.isArray(after.trainingDays)) return null;
  const days = after.trainingDays;
  if (!days.every((d) => Number.isInteger(d) && d >= 1 && d <= 7)) return null;
  const parsed = parseSessions(after.sessions);
  return "sessions" in parsed ? { name: after.name, trainingDays: days as number[], sessions: parsed.sessions, blocks: parseBlocks(after.blocks) } : null;
}

/** The plan that was active when a new plan was proposed, to reactivate if it is undone. */
export const previousActiveOf = (before: unknown): string | null => (isObj(before) && typeof before.activePlanId === "string" ? before.activePlanId : null);

/** Every exercise id used in the sessions. */
export const exerciseIdsIn = (sessions: readonly PlanSession[]): string[] => [...new Set(sessions.flatMap((s) => s.exercises.map((e) => e.exerciseId)))];
