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

export const STANDARD_PLATES: PlateStock[] = [
  { kg: 25, count: 8 },
  { kg: 20, count: 2 },
  { kg: 15, count: 2 },
  { kg: 10, count: 2 },
  { kg: 5, count: 2 },
  { kg: 2.5, count: 2 },
  { kg: 1.25, count: 2 },
];

/**
 * Closest load not above the target that the given plates can build, greedy heaviest-first.
 * Works in grams to avoid float drift (1.25 kg plates).
 */
export function plateMath(target: number, bar = 20, stock: PlateStock[] = STANDARD_PLATES): PlateLoad {
  const perSide: number[] = [];
  let remaining = Math.round(((target - bar) / 2) * 1000);
  if (remaining <= 0) return { total: bar, perSide };
  const sorted = [...stock].sort((a, b) => b.kg - a.kg);
  for (const p of sorted) {
    const g = Math.round(p.kg * 1000);
    let pairs = Math.floor(p.count / 2);
    while (pairs > 0 && remaining >= g) {
      perSide.push(p.kg);
      remaining -= g;
      pairs--;
    }
  }
  const sideKg = perSide.reduce((s, k) => s + k, 0);
  return { total: Math.round((bar + sideKg * 2) * 1000) / 1000, perSide };
}

/** Round to the nearest achievable barbell load at or below the target. */
export function roundToPlates(target: number, bar = 20, stock: PlateStock[] = STANDARD_PLATES): number {
  return plateMath(target, bar, stock).total;
}
