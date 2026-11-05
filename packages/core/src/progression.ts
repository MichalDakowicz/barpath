import { stepLoad, plateMath, STANDARD_PLATES, type PlateStock } from "./plates";

// Load progression by effort, no LLM: what to lift next time from how the last session felt, how
// to correct inside a session, and when a steady trend justifies changing the plan itself.

export interface LoadRule {
  /** Highest RPE this rule covers. */
  upTo: number;
  /** Change to the working weight, in percent. `null`: whatever the plan says. */
  percent: number | null;
}

/** Last session's top-set RPE to next session's change (the spec's table). */
export const RPE_TABLE: LoadRule[] = [
  { upTo: 6.5, percent: 5 },
  { upTo: 7.5, percent: 2.5 },
  { upTo: 8, percent: null },
  { upTo: 9, percent: 0 },
  { upTo: 10, percent: -5 },
];

/** Percent change to make after a session whose hardest work set was this RPE. `planPercent` is the plan's own step. */
export function percentFor(rpe: number, planPercent = 2.5): number {
  const rule = RPE_TABLE.find((r) => rpe <= r.upTo) ?? RPE_TABLE[RPE_TABLE.length - 1]!;
  return rule.percent ?? planPercent;
}

export interface NextLoadOptions {
  planPercent?: number;
  bar?: number;
  plates?: readonly PlateStock[];
  /** Without a bar (dumbbells, machines): round to this step in kg. */
  step?: number;
}

/**
 * The weight for next session from last session's weight and top-set RPE. Barbell loads are
 * rounded to the plates; a rise never rounds back down to the same weight, a drop never up.
 */
export function nextLoad(last: number, rpe: number, o: NextLoadOptions = {}): number {
  const pct = percentFor(rpe, o.planPercent);
  const raw = last * (1 + pct / 100);
  if (o.bar === undefined) {
    const step = o.step ?? 2.5;
    const rounded = Math.round(raw / step) * step;
    return Math.round((pct > 0 && rounded <= last ? last + step : pct < 0 && rounded >= last ? last - step : rounded) * 100) / 100;
  }
  const plates = o.plates ?? STANDARD_PLATES;
  const near = plateMath(raw, o.bar, plates).total;
  // plateMath rounds down; take the closer of it and the next load up.
  const up = stepLoad(near, 1, o.bar, plates);
  const best = Math.abs(up - raw) < Math.abs(raw - near) ? up : near;
  if (pct > 0 && best <= last) return stepLoad(last, 1, o.bar, plates);
  if (pct < 0 && best >= last) return stepLoad(last, -1, o.bar, plates);
  return best;
}

export interface LiveSet {
  weight: number;
  reps: number;
  rpe: number;
}

/**
 * Correction inside a session: after a set, how to change the next one. Compares the effort you
 * reported with the effort the plan aimed for (target RPE, 10 minus RIR) and moves the next set's
 * weight by about 2.5 % per RPE point off, capped at 7.5 %. Within one RPE of the target: no change.
 */
export function liveAdjustment(targetRpe: number, done: LiveSet): { percent: number; text: string | null } {
  const gap = targetRpe - done.rpe;
  if (Math.abs(gap) <= 1) return { percent: 0, text: null };
  const percent = Math.max(-7.5, Math.min(7.5, Math.round(gap * 2.5 * 2) / 2));
  return {
    percent,
    text: gap > 0 ? `That felt lighter than planned (RPE ${done.rpe}). Add about ${percent}% to the next set.` : `That felt heavier than planned (RPE ${done.rpe}). Take about ${-percent}% off the next set.`,
  };
}

/** Next set's weight after a live correction, rounded like `nextLoad`. */
export function applyAdjustment(weight: number, percent: number, o: Pick<NextLoadOptions, "bar" | "plates" | "step"> = {}): number {
  if (percent === 0) return weight;
  if (o.bar === undefined) {
    const step = o.step ?? 2.5;
    return Math.max(0, Math.round((weight * (1 + percent / 100)) / step) * step);
  }
  const target = plateMath(weight * (1 + percent / 100), o.bar, o.plates ?? STANDARD_PLATES).total;
  return target;
}

export type Trend = "up" | "down";

/**
 * The plan changes only on a steady trend: the same direction in each of the last 3 sessions.
 * `efforts` are each session's top-set RPE minus the planned RPE, oldest first. Returns "up" when
 * the plan is consistently too easy (raise it), "down" when too hard.
 */
export function planTrend(efforts: readonly number[], threshold = 1): Trend | null {
  const last = efforts.slice(-3);
  if (last.length < 3) return null;
  if (last.every((e) => e <= -threshold)) return "up";
  if (last.every((e) => e >= threshold)) return "down";
  return null;
}
