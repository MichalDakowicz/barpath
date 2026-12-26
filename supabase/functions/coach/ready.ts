// The read tools of the coach in our own chat: the same data as the plain ones, ready to be said, so a small model has
// nothing left to count, compare or work out (planFacts.ts and logFacts.ts in core say what went wrong without it).

import { barSaid, comingRound, historyFacts, landmarksFor, nextOf, planFacts, runCalcTool, weekFacts, weekPlanned, weekSaid } from "../_shared/core.js";

type Args = Record<string, unknown>;
type Facts = Parameters<typeof planFacts>[0];
type Week = Parameters<typeof weekFacts>[0];

/** What the other tools of the turn read already, as the lifter. */
export interface Sources {
  calcContext(): Promise<Parameters<typeof runCalcTool>[2] & { gym: { name: string; bars: number[]; dumbbells: unknown; stackStep: unknown; equipment: unknown } | null }>;
  /** The active plan and one round of its sessions as the app will ask for them. */
  planned(): Promise<(Pick<Facts, "plan" | "lookup" | "last" | "bar" | "plates" | "gymSaved"> & { coming: ReturnType<typeof comingRound>; done: { startedAt: string }[] }) | null>;
  profile(): Promise<{ effort_scale: Facts["scale"]; experience: Week["experience"] }>;
  landmarks(): Promise<Week["landmarks"]>;
  /** The sets get_history asks for, newest first, and how many it takes at most. */
  logged(args: Args): Promise<{ rows: Week["sets"]; limit: number }>;
  today(): string;
  /** The lifter's day of a moment. */
  day(at: string): string;
  /** The tool as an agent outside the app gets it. */
  raw(name: string, args: Args): Promise<unknown>;
}

/** Returns `ready(toolName, args)`; undefined for a tool without a form of its own, or when there is no plan. */
export function readyTools(from: Sources) {
  return async (name: string, args: Args): Promise<unknown> => {
    switch (name) {
      case "get_plan": {
        const [week, p, marks] = await Promise.all([from.planned(), from.profile(), from.landmarks()]);
        if (!week) return undefined;
        const today = from.today();
        return planFacts({
          ...week, today, scale: p.effort_scale,
          trainedToday: week.done.some((w) => w.startedAt.slice(0, 10) === today),
          setsAWeek: weekSaid(weekPlanned(week.coming, week.plan.trainingDays, week.lookup), landmarksFor(p.experience, marks)),
        });
      }
      case "get_gym": {
        const { bar, plates, gym } = await from.calcContext();
        return {
          bar_and_plates: barSaid(bar, plates, !!gym),
          ...(gym && { name: gym.name, ...(gym.bars.length > 1 && { bars: gym.bars }), dumbbells: gym.dumbbells, stackStep: gym.stackStep, equipment: gym.equipment }),
        };
      }
      case "get_history": {
        const [{ rows, limit }, p] = await Promise.all([from.logged(args), from.profile()]);
        return historyFacts(rows, { dayOf: from.day, scale: p.effort_scale, cut: rows.length === limit, compare: typeof args.exercise_id === "string" });
      }
      case "get_prs": {
        const id = args.exercise_id;
        if (typeof id !== "string") return undefined;
        const [records, week, p] = await Promise.all([from.raw(name, args) as Promise<object[]>, from.planned(), from.profile()]);
        const next = week && nextOf(id, week.coming, { ...week, scale: p.effort_scale });
        // First, so the plan's weight is read before the estimate a load could be worked out from.
        return next ? (records.length ? records : [{ exercise_id: id, best_sets: "none logged" }]).map((r) => ({ next_in_plan: next, ...r })) : records;
      }
      case "weekly_volume": {
        const [ctx, week, p, marks] = await Promise.all([from.calcContext(), from.planned(), from.profile(), from.landmarks()]);
        const { days } = runCalcTool(name, args, ctx) as { days: number };
        return weekFacts(
          { sets: ctx.sets, days, experience: p.experience, landmarks: marks, now: ctx.now, lookup: ctx.lookup },
          week && { sets: weekPlanned(week.coming, week.plan.trainingDays, week.lookup), trained: week.done.map((w) => w.startedAt.slice(0, 10)), next: week.coming[0]?.day ?? null, today: from.today() },
        );
      }
    }
  };
}
