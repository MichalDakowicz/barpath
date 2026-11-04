const kgFmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export const kg = (v: number) => kgFmt.format(Math.round(v * 100) / 100);

/** Display maxes to the nearest 0.5 kg; extra precision is noise. */
export const kgHalf = (v: number) => kg(Math.round(v * 2) / 2);

export function daysAgo(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
}

export function when(iso: string): string {
  const d = daysAgo(iso);
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  return `${d} days ago`;
}
