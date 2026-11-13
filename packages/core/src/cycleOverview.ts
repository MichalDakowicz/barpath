import { BLOCK_LABEL, type BlockKind } from "./blocks";
import { isMain } from "./adjust";
import type { Plan, PlanExercise } from "./plan";
import { maxDayLift, prescribe, type PrescribeOptions } from "./prescribe";
import { isWorkSet } from "./setKind";

// The whole cycle at a glance: every session's main lift in every week, as prescribe works it out.

export interface OverviewLift {
  exerciseId: string;
  /** Work sets (warm-ups and cool-downs left out); the test week's max day is its one top attempt. */
  sets: number;
  /** Reps of the heaviest set, or of the first when none has a load. */
  reps: number;
  /** The heaviest load; unset when the plan has none and there is no history to start from. */
  weight?: number;
  /** The max day's top attempt rather than straight sets. */
  top?: boolean;
}

export interface OverviewCell {
  sessionId: string;
  /** Missing when the session has no exercise with a work set. */
  main?: OverviewLift;
  /** Work sets in the whole session that week. */
  hardSets: number;
}

export interface OverviewRow {
  /** 0-based week of the cycle. */
  week: number;
  /** "Accumulation 1" … "Accumulation 4", "Deload". */
  label: string;
  kind: BlockKind;
  blockIndex: number;
  cells: OverviewCell[];
}

const workSets = (e: PlanExercise) => e.sets.filter(isWorkSet);

function lift(e: PlanExercise, top: boolean): OverviewLift | undefined {
  const work = workSets(e);
  if (!work.length) return undefined;
  const heaviest = work.reduce((best, s) => ((s.weight ?? 0) > (best.weight ?? 0) ? s : best));
  const out: OverviewLift = { exerciseId: e.exerciseId, sets: top ? 1 : work.length, reps: heaviest.reps };
  if (heaviest.weight) out.weight = heaviest.weight;
  if (top) out.top = true;
  return out;
}

/** One row per week of the plan's cycle and one cell per session; no rows for a plan without blocks. */
export function cycleOverview(plan: Plan, o: PrescribeOptions = {}): OverviewRow[] {
  const rows: OverviewRow[] = [];
  for (const [blockIndex, block] of (plan.blocks ?? []).entries()) {
    for (let week = 0; week < block.weeks; week++) {
      const cells = plan.sessions.map((session): OverviewCell => {
        const made = prescribe(session, block.kind, week, o);
        const test = block.kind === "test";
        const at = test ? maxDayLift(session, o) : made.exercises.findIndex((e, i) => isMain(e, i) && workSets(e).length > 0);
        const main = made.exercises[at];
        const found = main && lift(main, test);
        return { sessionId: session.id, ...(found && { main: found }), hardSets: made.exercises.reduce((n, e) => n + workSets(e).length, 0) };
      });
      rows.push({ week: rows.length, label: block.weeks > 1 ? `${BLOCK_LABEL[block.kind]} ${week + 1}` : BLOCK_LABEL[block.kind], kind: block.kind, blockIndex, cells });
    }
  }
  return rows;
}
