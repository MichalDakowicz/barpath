import { e1rm } from "./e1rm";
import { kg, kgHalf } from "./format";
import { bestE1rm, recordTracker, setRecords, type LoggedSet, type PrHit } from "./pr";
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
  const records = recordTracker();
  for (const s of sorted) {
    for (const hit of records.check(s)) out.push({ ...hit, set: s });
    records.add(s);
  }
  return out;
}

/** The records a logged set beat when it was done, against the sets before it. */
export const prsOf = (sets: readonly LoggedSet[], set: LoggedSet) => setRecords(sets.filter((s) => s.at < set.at), set);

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

export interface PrGroup<S extends LoggedSet = LoggedSet> {
  set: S;
  /** Records the set holds, the weight record (1RM or rep PR) first. */
  hits: PrHit[];
}

/** One entry per set: a heavy single is often a 1RM and an e1RM at once. Keeps the events' order. */
export function bySet<S extends LoggedSet>(events: readonly PrEvent<S>[]): PrGroup<S>[] {
  const out: PrGroup<S>[] = [];
  for (const { set, ...hit } of events) {
    const last = out[out.length - 1];
    if (last?.set === set) last.hits.push(hit);
    else out.push({ set, hits: [hit] });
  }
  for (const g of out) g.hits.sort((a, b) => Number(a.kind === "e1rm") - Number(b.kind === "e1rm"));
  return out;
}

/** Tonnage of the work sets: warm-ups, cool-downs and skipped sets don't count. */
export const volumeOf = (sets: readonly LoggedSet[]) => sets.reduce((t, s) => (isWorkSet(s) ? t + s.weight * s.reps : t), 0);

/** "5 sets · 2,350 kg", plus how many were skipped. */
export function daySummary(sets: readonly LoggedSet[]): string {
  const skipped = sets.filter((s) => s.skipped).length;
  const done = sets.length - skipped;
  return `${done} set${done === 1 ? "" : "s"} · ${kg(volumeOf(sets))} kg${skipped ? ` · ${skipped} skipped` : ""}`;
}
