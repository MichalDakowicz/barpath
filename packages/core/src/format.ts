const kgFmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export const kg = (v: number) => kgFmt.format(Math.round(v * 100) / 100);

/** Display maxes to the nearest 0.5 kg; extra precision is noise. */
export const kgHalf = (v: number) => kg(Math.round(v * 2) / 2);

/** "25, 20 and 5". */
export const listed = (words: readonly string[]) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : (words[0] ?? ""));

export function daysAgo(iso: string, now = Date.now()): number {
  return Math.floor((now - new Date(iso).getTime()) / 864e5);
}

export function when(iso: string, now = Date.now()): string {
  const d = daysAgo(iso, now);
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  return `${d} days ago`;
}

const dayFmt = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

/** "Wed, 4 Nov 2026" for a YYYY-MM-DD day key. */
export const dayLabel = (day: string) => dayFmt.format(new Date(day));
export const timeLabel = (iso: string) => timeFmt.format(new Date(iso));
