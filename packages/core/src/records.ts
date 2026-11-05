import { daysAgo } from "./format";
import type { PrKind } from "./pr";
import type { Point, PrEvent } from "./progress";

// Filters for the Records screens: a time window for the e1RM chart and the PR feed.

export type Period = "1m" | "3m" | "6m" | "1y" | "all";

export const PERIODS: { id: Period; label: string; days: number | null }[] = [
  { id: "1m", label: "1M", days: 31 },
  { id: "3m", label: "3M", days: 92 },
  { id: "6m", label: "6M", days: 183 },
  { id: "1y", label: "1Y", days: 366 },
  { id: "all", label: "All", days: null },
];

/** Whether a timestamp or YYYY-MM-DD day falls inside the period, counting back from now. */
export function inPeriod(at: string, period: Period, now = Date.now()): boolean {
  const days = PERIODS.find((p) => p.id === period)?.days ?? null;
  return days === null || daysAgo(at, now) < days;
}

export const pointsIn = (points: Point[], period: Period, now = Date.now()) => points.filter((p) => inPeriod(p.day, period, now));

export interface PrFilter {
  /** Omitted = every lift. */
  exerciseId?: string;
  /** Omitted = every kind of record. */
  kind?: PrKind;
  period: Period;
}

/** PRs matching the filter, newest first. */
export function filterPrs<E extends PrEvent>(events: E[], f: PrFilter, now = Date.now()): E[] {
  return events
    .filter(
      (e) =>
        (f.exerciseId === undefined || e.set.exerciseId === f.exerciseId) &&
        (f.kind === undefined || e.kind === f.kind) &&
        inPeriod(e.set.at, f.period, now),
    )
    .sort((a, b) => b.set.at.localeCompare(a.set.at));
}
