import type { LoggedSet, SetTarget } from "./pr";
import type { Workout } from "./plan";
import type { SetKind } from "./setKind";

// Pure pieces of the local-first set sync, shared by the web and mobile stores. Each app owns
// its own storage and timers; the rules for what gets sent and what wins live here.

export interface StoredSet extends LoggedSet {
  id: string;
}

/** A pending change for one set. The outbox keeps at most one per set id. */
export type SetOp = { kind: "upsert"; set: StoredSet } | { kind: "delete"; id: string };

/** `workout_set` as Supabase returns it; numeric columns may arrive as strings. */
export interface SetRow {
  id: string;
  exercise_id: string;
  weight: number | string;
  reps: number;
  rpe: number | string | null;
  performed_at: string;
  workout_id: string | null;
  kind: SetKind;
  bodyweight: number | string | null;
  video_url: string | null;
  plates: number[] | null;
  target_weight: number | string | null;
  target_reps: number | null;
  target_rir: number | string | null;
  skipped: boolean;
}

export const SET_COLUMNS = "id, exercise_id, weight, reps, rpe, performed_at, workout_id, kind, bodyweight, video_url, plates, target_weight, target_reps, target_rir, skipped";

export const opId = (op: SetOp) => (op.kind === "upsert" ? op.set.id : op.id);

export const toRow = (s: StoredSet) => ({
  id: s.id,
  exercise_id: s.exerciseId,
  weight: s.weight,
  reps: s.reps,
  rpe: s.rpe ?? null,
  performed_at: s.at,
  workout_id: s.workoutId ?? null,
  kind: s.kind ?? "normal",
  bodyweight: s.bodyweight ?? null,
  video_url: s.videoUrl ?? null,
  plates: s.plates ?? null,
  target_weight: s.target?.weight ?? null,
  target_reps: s.target?.reps ?? null,
  target_rir: s.target?.rir ?? null,
  skipped: s.skipped ?? false,
});

export const fromRow = (r: SetRow): StoredSet => ({
  id: r.id,
  exerciseId: r.exercise_id,
  weight: Number(r.weight),
  reps: r.reps,
  rpe: r.rpe === null ? undefined : Number(r.rpe),
  at: r.performed_at,
  ...(r.workout_id ? { workoutId: r.workout_id } : {}),
  ...(r.kind && r.kind !== "normal" ? { kind: r.kind } : {}),
  ...(r.bodyweight === null || r.bodyweight === undefined ? {} : { bodyweight: Number(r.bodyweight) }),
  ...(r.video_url ? { videoUrl: r.video_url } : {}),
  ...(r.plates?.length ? { plates: r.plates.map(Number) } : {}),
  ...(targetFromRow(r) ? { target: targetFromRow(r) } : {}),
  ...(r.skipped ? { skipped: true } : {}),
});

function targetFromRow(r: SetRow): SetTarget | undefined {
  const t: SetTarget = {
    ...(r.target_weight == null ? {} : { weight: Number(r.target_weight) }),
    ...(r.target_reps == null ? {} : { reps: r.target_reps }),
    ...(r.target_rir == null ? {} : { rir: Number(r.target_rir) }),
  };
  return Object.keys(t).length ? t : undefined;
}

/** Add an op, replacing any older op for the same set: only the latest change needs sending. */
export function queueOp(outbox: readonly SetOp[], op: SetOp): SetOp[] {
  const id = opId(op);
  return [...outbox.filter((o) => opId(o) !== id), op];
}

/** One batch for the server: rows to upsert and ids to delete. */
export function splitBatch(ops: readonly SetOp[]) {
  return {
    upserts: ops.flatMap((o) => (o.kind === "upsert" ? [toRow(o.set)] : [])),
    deletes: ops.flatMap((o) => (o.kind === "delete" ? [o.id] : [])),
  };
}

/** Server rows are the truth, except for changes still waiting in the outbox. Sorted by time. */
export function mergeServer(rows: readonly StoredSet[], outbox: readonly SetOp[]): StoredSet[] {
  const byId = new Map(rows.map((s) => [s.id, s]));
  for (const op of outbox) {
    if (op.kind === "upsert") byId.set(op.set.id, op.set);
    else byId.delete(op.id);
  }
  return [...byId.values()].sort((a, b) => a.at.localeCompare(b.at));
}

type WriteError = { code?: string } | null;

/**
 * What a write's error means. A constraint violation (Postgres class 23: foreign key, check,
 * not null) fails the same way on every retry; anything else (network, 5xx, auth) is worth
 * retrying. Offline requests come back as an error with an empty code, not as an exception.
 */
export function writeOutcome(error: WriteError): "sent" | "permanent" | "transient" {
  if (!error) return "sent";
  return error.code?.startsWith("23") ? "permanent" : "transient";
}

/**
 * Result of sending a whole outbox batch of upserts. Only a clean send settles its ops; a
 * constraint error asks for a one-by-one resend (`refused`); anything else changes nothing.
 */
export function settleBatch(batch: readonly { seq: number; op: SetOp }[], error: WriteError) {
  const outcome = writeOutcome(error);
  return {
    settled: outcome === "sent" ? batch.filter((q) => q.op.kind === "upsert").map((q) => q.seq) : [],
    refused: outcome === "permanent",
    ok: outcome === "sent",
  };
}

/**
 * The workout to send instead when the server refused it because its plan no longer exists (undone
 * or deleted while it was being trained); null for any other refusal. `planKnown`: the plan is
 * still on this device, so it may only not have arrived yet and the workout waits for it.
 */
export function withoutLostPlan(w: Workout, error: { code?: string; message?: string }, planKnown: boolean): Workout | null {
  if (planKnown || !w.planId || error.code !== "23503" || !error.message?.includes("workout_plan_id_fkey")) return null;
  const { planId: _, ...rest } = w;
  return rest;
}

/**
 * What to do with one set after it was sent alone. `workoutKnown`: its workout is still on the
 * device, so a missing server row just means the workout hasn't arrived yet and the set waits.
 * Only skipped sets (adherence data) are ever discarded; a real logged set is resent without
 * its workout when that is the problem, and otherwise parked, never deleted.
 */
export function judgeWrite(set: StoredSet, error: WriteError, workoutKnown: boolean): "sent" | "transient" | "detach" | "park" | "drop" {
  const outcome = writeOutcome(error);
  if (outcome !== "permanent") return outcome;
  if (set.skipped) return "drop";
  if (error?.code === "23503" && set.workoutId) return workoutKnown ? "transient" : "detach";
  return "park";
}
