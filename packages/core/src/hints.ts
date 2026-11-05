import type { EffortScale } from "./profile";
import { kg } from "./format";
import type { PlateStock } from "./plates";
import type { LoggedSet } from "./pr";
import { applyAdjustment, liveAdjustment, nextLoad, percentFor } from "./progression";
import { isWorkSet } from "./setKind";
import { effortText } from "./workout";

// Load suggestions shown in the workout: before the first set (from how the last session felt) and
// after each set (from how that set felt against the plan). Code only; the lifter taps to use one.

export interface LoadHint {
  text: string;
  /** Weight to put on the rows it applies to. */
  weight: number;
}

export interface HintContext {
  scale: EffortScale;
  /** Set for barbell lifts: loads round to the plates. */
  bar?: number;
  plates?: readonly PlateStock[];
}

const rounding = (c: HintContext) => ({ bar: c.bar, plates: c.plates, step: 2.5 });

/**
 * Before the first work set: take the heaviest work set of the last session that has an effort
 * and apply the RPE table. `current` is what the row is prefilled with; no hint when it already matches.
 */
export function startHint(previous: readonly LoggedSet[], current: number, c: HintContext): LoadHint | null {
  const top = previous.filter((s) => isWorkSet(s) && s.rpe !== undefined).sort((a, b) => b.weight - a.weight)[0];
  if (!top || top.rpe === undefined) return null;
  const weight = nextLoad(top.weight, top.rpe, rounding(c));
  if (weight === current) return null;
  const pct = percentFor(top.rpe);
  const move = pct > 0 ? `up ${pct}%` : pct < 0 ? `down ${-pct}%` : "hold";
  return { weight, text: `Last time ${kg(top.weight)} × ${top.reps} at ${effortText(top.rpe, c.scale)}: ${move} → ${kg(weight)} kg` };
}

/**
 * After a work set: compare how it felt with the plan's target RIR. `nextWeight` is what the
 * next row is set to. Null when the set was within one RPE of the target or there is nothing to compare.
 */
export function liveHint(done: LoggedSet, targetRir: number | undefined, nextWeight: number, c: HintContext): LoadHint | null {
  if (targetRir === undefined || done.rpe === undefined || !isWorkSet(done)) return null;
  const adj = liveAdjustment(10 - targetRir, { weight: done.weight, reps: done.reps, rpe: done.rpe });
  if (!adj.text) return null;
  const weight = applyAdjustment(nextWeight, adj.percent, rounding(c));
  if (weight === nextWeight) return null;
  return { weight, text: `${adj.text} → ${kg(weight)} kg` };
}
