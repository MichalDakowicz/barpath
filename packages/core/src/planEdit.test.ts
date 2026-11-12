import { describe, expect, it } from "vitest";
import { activate, addSet, addStrengthCycle, planFromRow, planToRow, removeCycle, restartCycle, setPlanBlockWeeks, move, newPlan, sessionName, setsSummary, toggleDay, updateSet, type PlanExercise } from "./index";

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

describe("strength cycle edits", () => {
  const ids = () => {
    let n = 0;
    return () => `b${++n}`;
  };
  it("adds the cycle starting now, restarts it and removes it", () => {
    const withCycle = addStrengthCycle(plan, ids(), "2026-11-10T00:00:00Z");
    expect(withCycle.blocks).toHaveLength(6);
    expect(withCycle.cycleStart).toBe("2026-11-10T00:00:00Z");
    expect(restartCycle(withCycle, "2026-12-01T00:00:00Z").cycleStart).toBe("2026-12-01T00:00:00Z");
    const removed = removeCycle(withCycle);
    expect(removed.blocks).toEqual([]);
    expect(removed.cycleStart).toBeUndefined();
    expect("cycleStart" in removed).toBe(true);
  });
  it("changes one block's weeks within 1 to 8", () => {
    const withCycle = addStrengthCycle(plan, ids(), "t");
    expect(setPlanBlockWeeks(withCycle, "b1", 6).blocks![0]!.weeks).toBe(6);
    expect(setPlanBlockWeeks(withCycle, "b1", 20).blocks![0]!.weeks).toBe(8);
    expect(setPlanBlockWeeks(withCycle, "b2", 0).blocks![1]!.weeks).toBe(1);
    expect(withCycle.blocks![0]!.weeks).toBe(4);
  });
});

describe("plan rows and the cycle", () => {
  const row = { id: "p", name: "P", training_days: [1], active: true, sessions: [], blocks: [{ id: "a", kind: "deload" as const, weeks: 1 }], cycle_start: "2026-11-02T00:00:00Z", updated_at: "t" };
  it("round-trips blocks and the cycle start", () => {
    const { updated_at: _u, ...sent } = row;
    expect(planToRow(planFromRow(row))).toEqual(sent);
  });
  it("sends the removal of a cycle", () => {
    const r = planToRow(removeCycle(planFromRow(row)));
    expect(r.blocks).toEqual([]);
    expect(r.cycle_start).toBeNull();
    expect(planFromRow({ ...row, blocks: [], cycle_start: null })).not.toHaveProperty("blocks");
  });
  it("leaves the cycle columns out for a plan that never carried them", () => {
    const r = planToRow(planFromRow({ ...row, blocks: [], cycle_start: null }));
    expect(r).not.toHaveProperty("blocks");
    expect(r).not.toHaveProperty("cycle_start");
  });
});
