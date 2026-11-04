import { bestE1rm, detectPrs, type LoggedSet, type PrHit } from "@barpath/core";

export interface PrEvent extends PrHit {
  set: LoggedSet;
}

/** Replays the log in order and records every PR as it happened. */
export function prTimeline(sets: LoggedSet[]): PrEvent[] {
  const sorted = [...sets].sort((a, b) => a.at.localeCompare(b.at));
  const out: PrEvent[] = [];
  sorted.forEach((s, i) => {
    for (const hit of detectPrs(sorted.slice(0, i), s)) {
      // First-ever set of a lift is trivially a "record"; skip it.
      if (hit.previous !== null) out.push({ ...hit, set: s });
    }
  });
  return out;
}

export interface LiftSummary {
  exerciseId: string;
  e1rm: number;
  lastPr: PrEvent | null;
  sets: LoggedSet[];
}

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
