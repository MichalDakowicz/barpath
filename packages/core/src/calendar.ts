import { localDay } from "./prEntry";

// Month grid for the date pickers. Weeks start on Monday.

export interface Month {
  year: number;
  /** 0–11. */
  month: number;
}

/** Two-letter column heads for the month grid. */
export const CAL_WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

const monthFmt = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" });

export const monthLabel = (m: Month) => monthFmt.format(new Date(m.year, m.month, 1));

export const monthOf = (day: string): Month => ({ year: Number(day.slice(0, 4)), month: Number(day.slice(5, 7)) - 1 });

export function shiftMonth(m: Month, by: number): Month {
  const d = new Date(m.year, m.month + by, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

/** Weeks of YYYY-MM-DD days; null pads the first and last week. */
export function monthGrid(m: Month): (string | null)[][] {
  const first = new Date(m.year, m.month, 1);
  const days = new Date(m.year, m.month + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const cells: (string | null)[] = Array<null>(lead).fill(null);
  for (let d = 1; d <= days; d++) cells.push(localDay(new Date(m.year, m.month, d)));
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** Day shifted by whole days, as YYYY-MM-DD. */
export function addDays(day: string, by: number): string {
  const m = monthOf(day);
  return localDay(new Date(m.year, m.month, Number(day.slice(8, 10)) + by));
}
