import { e1rm } from "./e1rm";
import { kg, kgHalf } from "./format";
import { beatenPrs, bestE1rm, type LoggedSet, type PrHit } from "./pr";
import { isWorkSet } from "./setKind";

// Derived views of the set log that the apps' screens show: PR history, per-lift summaries,
// e1RM trend points and day groups.

export interface PrEvent<S extends LoggedSet = LoggedSet> extends PrHit {
  set: S;
}

/** Replays the log in order and records every PR as it happened. */
export function prTimeline<S extends LoggedSet>(sets: S[]): PrEvent<S>[] {
  const sorted = [...sets].sort((a, b) => a.at.localeCompare(b.at));
  const out: PrEvent<S>[] = [];
  sorted.forEach((s, i) => {
    for (const hit of beatenPrs(sorted.slice(0, i), s)) out.push({ ...hit, set: s });
  });
  return out;
}

/** The records a logged set beat when it was done, against the sets before it. */
export const prsOf = (sets: readonly LoggedSet[], set: LoggedSet) => beatenPrs(sets.filter((s) => s.at < set.at), set);

export interface LiftSummary {
  exerciseId: string;
  e1rm: number;
  lastPr: PrEvent | null;
  sets: LoggedSet[];
}

/** One entry per lift that has sets, strongest first. */
export function summarize(sets: LoggedSet[]): LiftSummary[] {
  const timeline = prTimeline(sets);
  const ids = [...new Set(sets.map((s) => s.exerciseId))];
  return ids
    .map((id) => {
      const own = sets.filter((s) => s.exerciseId === id);
      const prs = timeline.filter((p) => p.set.exerciseId === id);
      return { exerciseId: id, e1rm: bestE1rm(own) ?? 0, lastPr: prs[prs.length - 1] ?? null, sets: own };
    })
    .sort((a, b) => b.e1rm - a.e1rm);
}

export const PR_LABEL: Record<PrHit["kind"], string> = {
  "1rm": "1RM",
  e1rm: "e1RM",
  rep: "Rep PR",
};

/** One line per record for the live PR toast: "5-rep PR · 120 kg · was 115". */
export function prText(hit: PrHit): string {
  const label = hit.kind === "rep" ? `${hit.reps}-rep PR` : PR_LABEL[hit.kind];
  const show = hit.kind === "e1rm" ? kgHalf : kg;
  return `${label} · ${show(hit.value)} kg${hit.previous === null ? "" : ` · was ${show(hit.previous)}`}`;
}

export interface Point {
  day: string;
  value: number;
}

/** Best e1RM per calendar day, oldest first. */
export function e1rmSeries(sets: LoggedSet[]): Point[] {
  const byDay = new Map<string, number>();
  for (const s of sets) {
    if (s.reps > 10 || !isWorkSet(s)) continue;
    const day = s.at.slice(0, 10);
    const v = e1rm(s.weight, s.reps, s.rpe);
    if (v > (byDay.get(day) ?? 0)) byDay.set(day, v);
  }
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, value]) => ({ day, value }));
}

/** Sets grouped by calendar day, newest day first; sets inside a day in the order done. */
export function byDay<S extends LoggedSet>(sets: S[]): [day: string, sets: S[]][] {
  const days = new Map<string, S[]>();
  for (const s of [...sets].sort((a, b) => b.at.localeCompare(a.at))) {
    const day = s.at.slice(0, 10);
    days.set(day, [...(days.get(day) ?? []), s]);
  }
  return [...days.entries()].map(([day, list]) => [day, list.reverse()]);
}
