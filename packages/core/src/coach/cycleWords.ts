import { cycleWeeks, weekAt, type BlockKind, type PlanBlock } from "../blocks";
import type { ExerciseLookup } from "../exercises";
import type { PlanSession } from "../plan";
import { prescribe, type PrescribeOptions } from "../prescribe";
import { setsText } from "./diff";

const NAMES: Partial<Record<BlockKind, string>> = { deload: ", easy", test: ", max test" };

/**
 * What the app asks for in each week of a new plan's cycle, on its first lift with a weight. Code writes it because
 * only code knows: a planner that told the lifter how to train a later week contradicted the app. Null without a cycle.
 */
export function cycleWords(sessions: readonly PlanSession[], blocks: readonly PlanBlock[], options: PrescribeOptions, lookup: ExerciseLookup): string | null {
  const lifts = sessions.flatMap((session) => session.exercises.map((e, i) => ({ session, e, i })));
  const lift = lifts.find(({ e }) => e.sets.some((s) => s.weight !== undefined)) ?? lifts[0];
  if (!lift) return null;

  const stretches: { from: number; to: number; text: string }[] = [];
  for (let w = 0; w < cycleWeeks(blocks); w++) {
    const at = weekAt(blocks, w)!;
    const sets = prescribe(lift.session, at.block.kind, at.week, options).exercises[lift.i]!.sets.filter((s) => !s.kind || s.kind === "normal");
    const text = `${NAMES[at.block.kind] ?? ""}: ${setsText(sets.map(({ reps, weight }) => ({ reps, weight })))}`;
    const last = stretches.at(-1);
    if (last?.text === text) last.to = w + 1;
    else stretches.push({ from: w + 1, to: w + 1, text });
  }
  if (!stretches.length) return null;
  const weeks = stretches.map((s) => `${s.from === s.to ? `Week ${s.from}` : `Weeks ${s.from} to ${s.to}`}${s.text}`);
  return [`The app sets every exercise for each week by itself, all in the same pattern. ${lookup(lift.e.exerciseId)?.name ?? lift.e.exerciseId} in ${lift.session.name}:`, ...weeks].join("\n");
}
