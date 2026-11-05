import type { Accent } from "./theme";

export interface PlateStock {
  /** Plate weight in kg. */
  kg: number;
  /** Total plates owned (both sides together). */
  count: number;
}

export interface PlateLoad {
  /** Achievable total, bar included. */
  total: number;
  /** Plates per side, heaviest first. */
  perSide: number[];
}

/** A gym's stock of one size: more pairs than any lift needs. */
export const PLENTY = 20;

/** Plate sizes offered in the plate picker, microplates included. */
export const PLATE_SIZES = [25, 20, 15, 10, 5, 2.5, 2, 1.25, 1, 0.5, 0.25];

export const STANDARD_PLATES: PlateStock[] = [25, 20, 15, 10, 5, 2.5, 1.25].map((kg) => ({ kg, count: PLENTY }));

/** Pick or drop a plate size; picked sizes count as plenty. Heaviest first. */
export function togglePlate(stock: readonly PlateStock[], kg: number): PlateStock[] {
  const has = stock.some((p) => p.kg === kg);
  return (has ? stock.filter((p) => p.kg !== kg) : [...stock, { kg, count: PLENTY }]).sort((a, b) => b.kg - a.kg);
}

const grams = (kg: number) => Math.round(kg * 1000);

/** Bar plus plates on both sides. */
export const loadOf = (perSide: readonly number[], bar: number) => (grams(bar) + 2 * perSide.reduce((t, p) => t + grams(p), 0)) / 1000;

/** More than fits on a sleeve with standard plates. */
export const MAX_PLATES_PER_SIDE = 12;

/** Add a plate to one side, keeping heaviest first (the order they go on the bar). A full side stays as is. */
export const addPlate = (perSide: readonly number[], kg: number) =>
  perSide.length >= MAX_PLATES_PER_SIDE ? [...perSide] : [...perSide, kg].sort((a, b) => b - a);

/** Competition colours for the big plates; the small ones stay plain. */
export const PLATE_ACCENT: Partial<Record<number, Accent>> = { 25: "red", 20: "blue", 15: "yellow", 10: "green" };

/** Drawn size of a plate relative to a 20/25 kg one: height and thickness. */
export function plateShape(kg: number): { height: number; width: number } {
  if (kg >= 20) return { height: 1, width: kg >= 25 ? 1 : 0.85 };
  if (kg >= 15) return { height: 0.86, width: 0.75 };
  if (kg >= 10) return { height: 0.72, width: 0.62 };
  if (kg >= 5) return { height: 0.5, width: 0.5 };
  if (kg >= 2) return { height: 0.38, width: 0.4 };
  return { height: 0.3, width: 0.32 };
}

/** a beats b: fewer plates, then heavier ones first. */
function better(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return a.length < b.length;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! > b[i]!;
  return false;
}

const cache = new Map<string, [number, number[]][]>();

/**
 * Every per-side weight the plates can build (in grams, ascending) with the plates for it.
 * Exact, unlike greedy: 15 + 10 for 25 kg works when there's no 25 left.
 */
function sideLoads(stock: readonly PlateStock[]): [number, number[]][] {
  const key = JSON.stringify(stock);
  const hit = cache.get(key);
  if (hit) return hit;
  const pairs = [...stock].sort((a, b) => b.kg - a.kg).flatMap((p) => Array<number>(Math.floor(p.count / 2)).fill(p.kg));
  const best = new Map<number, number[]>([[0, []]]);
  for (const kg of pairs) {
    for (const [sum, plates] of [...best]) {
      const next = sum + grams(kg);
      const cand = [...plates, kg];
      const cur = best.get(next);
      if (!cur || better(cand, cur)) best.set(next, cand);
    }
  }
  const out = [...best].sort((a, b) => a[0] - b[0]);
  cache.set(key, out);
  return out;
}

const toLoad = (bar: number, [g, perSide]: [number, number[]]): PlateLoad => ({ total: (grams(bar) + 2 * g) / 1000, perSide });

/** Closest load not above the target that the given plates can build. */
export function plateMath(target: number, bar = 20, stock: readonly PlateStock[] = STANDARD_PLATES): PlateLoad {
  const side = (grams(target) - grams(bar)) / 2;
  const loads = sideLoads(stock);
  let pick = loads[0]!;
  for (const l of loads) if (l[0] <= side) pick = l;
  return toLoad(bar, pick);
}

/** Round to the nearest achievable barbell load at or below the target. */
export function roundToPlates(target: number, bar = 20, stock: readonly PlateStock[] = STANDARD_PLATES): number {
  return plateMath(target, bar, stock).total;
}

/** The plates for exactly this weight, or null when it can't be loaded. */
export function platesFor(weight: number, bar = 20, stock: readonly PlateStock[] = STANDARD_PLATES): PlateLoad | null {
  const load = plateMath(weight, bar, stock);
  return grams(load.total) === grams(weight) ? load : null;
}

/** Next loadable weight above (1) or below (-1); stays put past the ends. */
export function stepLoad(weight: number, dir: -1 | 1, bar = 20, stock: readonly PlateStock[] = STANDARD_PLATES): number {
  const totals = sideLoads(stock).map((l) => grams(bar) + 2 * l[0]);
  const w = grams(weight);
  const next = dir === 1 ? totals.find((t) => t > w) : [...totals].reverse().find((t) => t < w);
  return next === undefined ? weight : next / 1000;
}
