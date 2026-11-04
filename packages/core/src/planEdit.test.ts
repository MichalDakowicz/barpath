import { describe, expect, it } from "vitest";
import { activate, addSet, move, newPlan, sessionName, setsSummary, toggleDay, updateSet, type PlanExercise } from "./index";

const plan = newPlan("p", "s1", "2026-11-05T00:00:00Z");

describe("plan edits", () => {
  it("names new sessions after the free letters", () => {
    expect(sessionName(plan)).toBe("Day B");
  });
  it("keeps training days sorted and toggles them", () => {
    expect(toggleDay(toggleDay(plan, 5), 1).trainingDays).toEqual([1, 5]);
    expect(toggleDay({ ...plan, trainingDays: [1, 5] }, 1).trainingDays).toEqual([5]);
  });
  it("moves items and ignores moves past the ends", () => {
    expect(move(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
    expect(move(["a", "b"], 0, -1)).toEqual(["a", "b"]);
  });
  it("copies the last set and clears optional fields", () => {
    const ex: PlanExercise = { exerciseId: "squat", sets: [{ reps: 5, weight: 100, rir: 2 }] };
    expect(addSet(ex).sets[1]).toEqual({ reps: 5, weight: 100, rir: 2 });
    expect(updateSet(ex, 0, { weight: undefined }).sets[0]).toEqual({ reps: 5, rir: 2 });
  });
  it("activates exactly one plan", () => {
    const plans = activate([{ ...plan, active: true }, { ...plan, id: "q" }], "q");
    expect(plans.map((p) => p.active)).toEqual([false, true]);
  });
  it("summarizes sets", () => {
    expect(setsSummary([{ reps: 5 }, { reps: 5 }, { reps: 3 }])).toBe("2 × 5 · 1 × 3");
  });
});
