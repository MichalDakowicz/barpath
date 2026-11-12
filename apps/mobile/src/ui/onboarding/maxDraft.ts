import { maxE1rm, type EffortScale, type MaxAnswer } from "@barpath/core";

/** One lift's inputs in the maxes step, in the lifter's own effort scale. */
export interface MaxDraft {
  mode?: "1rm" | "reps" | "unknown";
  weight?: number;
  reps?: number;
  effort?: number;
}

/** The answer a draft stands for; undefined while it is unanswered or incomplete. */
export function draftAnswer(d: MaxDraft, scale: EffortScale): MaxAnswer | undefined {
  if (d.mode === "unknown") return { kind: "unknown" };
  if (d.weight === undefined) return undefined;
  const a: MaxAnswer =
    d.mode === "1rm"
      ? { kind: "1rm", weight: d.weight }
      : { kind: "reps", weight: d.weight, reps: d.reps ?? 0, ...(d.effort === undefined ? {} : { rpe: scale === "rir" ? 10 - d.effort : d.effort }) };
  return d.mode && maxE1rm(a) !== undefined ? a : undefined;
}

/** The draft an earlier answer came from, to show it again when the lifter comes back to the step. */
export function answerDraft(a: MaxAnswer | undefined, scale: EffortScale): MaxDraft {
  if (!a) return {};
  if (a.kind === "unknown") return { mode: "unknown" };
  if (a.kind === "1rm") return { mode: "1rm", weight: a.weight };
  return { mode: "reps", weight: a.weight, reps: a.reps, ...(a.rpe === undefined ? {} : { effort: scale === "rir" ? 10 - a.rpe : a.rpe }) };
}
