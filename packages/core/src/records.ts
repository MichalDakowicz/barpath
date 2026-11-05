import { daysAgo } from "./format";
import { plateMath, platesFor, type PlateStock } from "./plates";
import type { LoggedSet, PrKind } from "./pr";
import { isWorkSet } from "./setKind";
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

export interface BarbellView {
  set: LoggedSet;
  /** Plates per side, heaviest first. */
  perSide: number[];
  /** False when the plates are plate math's closest load below the weight, not the weight itself. */
  exact: boolean;
}

/** The heaviest work set of a lift (latest on a tie), with the plates entered for it or worked out. */
export function topBarbell(sets: readonly LoggedSet[], bar: number, stock: readonly PlateStock[]): BarbellView | null {
  let top: LoggedSet | null = null;
  for (const s of sets) if (isWorkSet(s) && (!top || s.weight >= top.weight)) top = s;
  if (!top) return null;
  if (top.plates?.length) return { set: top, perSide: top.plates, exact: true };
  const exact = platesFor(top.weight, bar, stock);
  return { set: top, perSide: (exact ?? plateMath(top.weight, bar, stock)).perSide, exact: exact !== null };
}
