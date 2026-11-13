import type { Experience } from "./profile";
import { MUSCLES, type Muscle } from "./muscles";

// Volume landmarks per muscle, in hard sets per week: MEV (the least that still grows muscle) and
// MRV (the most you can recover from). Defaults follow the Renaissance Periodization landmarks
// (Israetel et al.) for trained lifters, scaled down for newer ones; users can override per muscle.

export interface Landmarks {
  mev: number;
  mrv: number;
}

/** A user's own landmarks for one muscle; a missing side keeps the default. */
export interface LandmarkOverride {
  muscle: Muscle;
  mev?: number;
  mrv?: number;
}

/** `landmark` as Supabase returns it. */
export interface LandmarkRow {
  muscle: string;
  mev: number | null;
  mrv: number | null;
}

export const LANDMARK_COLUMNS = "muscle, mev, mrv";

export const landmarkFromRow = (r: LandmarkRow): LandmarkOverride | null =>
  (MUSCLES as readonly string[]).includes(r.muscle) ? { muscle: r.muscle as Muscle, ...(r.mev !== null && { mev: r.mev }), ...(r.mrv !== null && { mrv: r.mrv }) } : null;

export const landmarkToRow = (l: LandmarkOverride) => ({ muscle: l.muscle, mev: l.mev ?? null, mrv: l.mrv ?? null });

/** For someone with three to five years of training. */
const BASE: Record<Muscle, Landmarks> = {
  chest: { mev: 8, mrv: 22 },
  back: { mev: 8, mrv: 25 },
  shoulders: { mev: 8, mrv: 26 },
  biceps: { mev: 8, mrv: 26 },
  triceps: { mev: 6, mrv: 18 },
  quads: { mev: 8, mrv: 20 },
  hamstrings: { mev: 6, mrv: 20 },
  glutes: { mev: 4, mrv: 16 },
  calves: { mev: 8, mrv: 16 },
  abs: { mev: 4, mrv: 20 },
  traps: { mev: 2, mrv: 16 },
  forearms: { mev: 2, mrv: 12 },
};

/** [MEV, MRV] multipliers on BASE: newer lifters need less to grow and recover from less. */
const SCALE: Record<Experience, [number, number]> = {
  lt1: [0.6, 0.55],
  "1to3": [0.8, 0.8],
  "3to5": [1, 1],
  "5plus": [1.1, 1.05],
};

/** Experience that isn't known is treated as one to three years. */
export function defaultLandmarks(experience: Experience | null): Record<Muscle, Landmarks> {
  const [mevMul, mrvMul] = SCALE[experience ?? "1to3"];
  const out = {} as Record<Muscle, Landmarks>;
  for (const m of MUSCLES) {
    const mev = Math.max(2, Math.round(BASE[m].mev * mevMul));
    out[m] = { mev, mrv: Math.max(mev + 4, Math.round(BASE[m].mrv * mrvMul)) };
  }
  return out;
}

/** The defaults with the user's overrides on top; an override that puts MEV above MRV raises MRV to meet it. */
export function landmarksFor(experience: Experience | null, overrides: readonly LandmarkOverride[] = []): Record<Muscle, Landmarks> {
  const out = defaultLandmarks(experience);
  for (const o of overrides) {
    const cur = out[o.muscle];
    if (!cur) continue;
    const mev = o.mev ?? cur.mev;
    out[o.muscle] = { mev, mrv: Math.max(mev, o.mrv ?? cur.mrv) };
  }
  return out;
}
