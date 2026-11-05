import { exerciseById } from "../exercises";
import type { Plan, PlanExercise, PlanSession, PlanSet } from "../plan";

const kg = (n: number) => `${Math.round(n * 100) / 100}`;

/** "3×5 @ 100 kg" for runs of identical sets, joined by commas: "1×8 @ 60 kg, 3×5 @ 100 kg". */
export function setsText(sets: readonly PlanSet[]): string {
  const runs: { text: string; n: number }[] = [];
  for (const s of sets) {
    const text = `${s.reps}${s.weight !== undefined ? ` @ ${kg(s.weight)} kg` : ""}${s.rir !== undefined ? ` RIR ${s.rir}` : ""}${s.kind && s.kind !== "normal" ? ` (${s.kind})` : ""}`;
    const last = runs[runs.length - 1];
    if (last && last.text === text) last.n++;
    else runs.push({ text, n: 1 });
  }
  return runs.map((r) => `${r.n}×${r.text}`).join(", ");
}

const nameOf = (e: PlanExercise) => exerciseById(e.exerciseId)?.name ?? e.exerciseId;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export interface DiffLine {
  kind: "added" | "removed" | "changed";
  /** Session name, then what changed. */
  session: string;
  text: string;
}

/** What a coach proposal changes, one line per added, removed or edited session and exercise. */
export function diffSessions(before: readonly PlanSession[], after: readonly PlanSession[]): DiffLine[] {
  const lines: DiffLine[] = [];
  const old = new Map(before.map((s) => [s.id, s]));
  for (const s of after) {
    const prev = old.get(s.id);
    if (!prev) {
      lines.push({ kind: "added", session: s.name, text: `New session with ${s.exercises.length} exercises` });
      continue;
    }
    old.delete(s.id);
    if (prev.name !== s.name) lines.push({ kind: "changed", session: s.name, text: `Renamed from ${prev.name}` });
    const prevEx = new Map(prev.exercises.map((e) => [e.exerciseId, e]));
    for (const e of s.exercises) {
      const was = prevEx.get(e.exerciseId);
      if (!was) lines.push({ kind: "added", session: s.name, text: `${nameOf(e)}: ${setsText(e.sets)}` });
      else if (!same(was.sets, e.sets) || was.rest !== e.rest) {
        const rest = was.rest !== e.rest ? ` (rest ${e.rest ?? "default"} s)` : "";
        lines.push({ kind: "changed", session: s.name, text: `${nameOf(e)}: ${setsText(was.sets)} → ${setsText(e.sets)}${rest}` });
      }
      prevEx.delete(e.exerciseId);
    }
    for (const e of prevEx.values()) lines.push({ kind: "removed", session: s.name, text: `${nameOf(e)}: ${setsText(e.sets)}` });
  }
  for (const s of old.values()) lines.push({ kind: "removed", session: s.name, text: "Session removed" });
  return lines;
}

/** The plan with the sessions of a coach change swapped in (accept: `after`, undo: `before`). */
export const withSessions = (plan: Plan, sessions: readonly PlanSession[], now: string): Plan => ({ ...plan, sessions: [...sessions], updatedAt: now });

/** The plan was edited after the coach proposed this, so the diff no longer matches it. */
export const isStale = (before: readonly PlanSession[], plan: Plan): boolean => !same(before, plan.sessions);
