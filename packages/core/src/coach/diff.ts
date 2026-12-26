import { exerciseById } from "../exercises";
import { clock } from "../rest";
import type { PlanExercise, PlanSession, PlanSet } from "../plan";

const kg = (n: number) => `${Math.round(n * 100) / 100}`;

/** Sets that read the same and follow each other, counted. */
export function runsOf<S>(sets: readonly S[], textOf: (s: S) => string): { text: string; n: number }[] {
  const runs: { text: string; n: number }[] = [];
  for (const s of sets) {
    const text = textOf(s);
    const last = runs[runs.length - 1];
    if (last && last.text === text) last.n++;
    else runs.push({ text, n: 1 });
  }
  return runs;
}

/** "3×5 @ 100 kg" for runs of identical sets, joined by commas: "1×8 @ 60 kg, 3×5 @ 100 kg". */
export const setsText = (sets: readonly PlanSet[]): string =>
  runsOf(sets, (s) => `${s.reps}${s.weight !== undefined ? ` @ ${kg(s.weight)} kg` : ""}${s.rir !== undefined ? ` RIR ${s.rir}` : ""}${s.kind && s.kind !== "normal" ? ` (${s.kind})` : ""}`)
    .map((r) => `${r.n}×${r.text}`)
    .join(", ");

const nameOf = (e: PlanExercise) => exerciseById(e.exerciseId)?.name ?? e.exerciseId;

/** Text of a JSON value that ignores what a round trip through a jsonb column changes: key order and undefined fields. */
const canonical = (v: unknown) => JSON.stringify(v, (_, x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
export const sameJson = (a: unknown, b: unknown) => canonical(a) === canonical(b);

export interface DiffLine {
  kind: "added" | "removed" | "changed";
  /** Session name. */
  session: string;
  /** The exercise, or what happened to the whole session. */
  name: string;
  /** What it was; the end it shares with `now` is left out. */
  was?: string;
  now?: string;
}

/** The part of `was` that `now` changes: "4×5" of "4×5 @ 100 kg" when that turns into "5×5 @ 100 kg". */
function changedPart(was: string, now: string): string {
  const a = was.split(" ");
  const b = now.split(" ");
  while (a.length > 1 && b.length > 1 && a.at(-1) === b.at(-1)) {
    a.pop();
    b.pop();
  }
  return a.join(" ").replace(/,$/, "");
}

const restText = (rest: number | undefined) => (rest === undefined ? "default rest" : `rest ${clock(rest)}`);

/** What a coach proposal changes, one line per added, removed or edited session and exercise. */
export function diffSessions(before: readonly PlanSession[], after: readonly PlanSession[]): DiffLine[] {
  const lines: DiffLine[] = [];
  const old = new Map(before.map((s) => [s.id, s]));
  for (const s of after) {
    const prev = old.get(s.id);
    if (!prev) {
      lines.push({ kind: "added", session: s.name, name: "New session", now: s.exercises.map((e) => `${nameOf(e)} ${setsText(e.sets)}`).join(", ") });
      continue;
    }
    old.delete(s.id);
    if (prev.name !== s.name) lines.push({ kind: "changed", session: s.name, name: "New name", was: prev.name, now: s.name });
    const prevEx = new Map(prev.exercises.map((e) => [e.exerciseId, e]));
    for (const e of s.exercises) {
      const was = prevEx.get(e.exerciseId);
      if (!was) lines.push({ kind: "added", session: s.name, name: nameOf(e), now: setsText(e.sets) });
      else if (!sameJson(was.sets, e.sets) || was.rest !== e.rest) {
        const rest = (x: PlanExercise) => (was.rest !== e.rest ? `, ${restText(x.rest)}` : "");
        const now = setsText(e.sets) + rest(e);
        lines.push({ kind: "changed", session: s.name, name: nameOf(e), was: changedPart(setsText(was.sets) + rest(was), now), now });
      }
      prevEx.delete(e.exerciseId);
    }
    for (const e of prevEx.values()) lines.push({ kind: "removed", session: s.name, name: nameOf(e), was: setsText(e.sets) });
  }
  for (const s of old.values()) lines.push({ kind: "removed", session: s.name, name: "Session removed" });
  return lines;
}
