import { describe, expect, it } from "vitest";
import { cycleOverview, strengthCycle, type Plan, type PlanSession } from "./index";

let n = 0;
const lower: PlanSession = {
  id: "s1",
  name: "Lower",
  exercises: [
    { exerciseId: "squat", sets: [{ reps: 5, weight: 100, kind: "warmup" }, ...Array.from({ length: 4 }, () => ({ reps: 5, weight: 120, rir: 2 }))] },
    { exerciseId: "leg_curl", sets: [{ reps: 10 }, { reps: 10 }, { reps: 10 }] },
  ],
};
const empty: PlanSession = { id: "s2", name: "Empty", exercises: [] };
const plan = (over: Partial<Plan> = {}): Plan => ({ id: "p", name: "P", trainingDays: [], active: true, updatedAt: "t", sessions: [lower, empty], blocks: strengthCycle(() => `b${++n}`), ...over });

describe("cycleOverview", () => {
  it("has no rows without a cycle", () => {
    expect(cycleOverview(plan({ blocks: undefined }))).toEqual([]);
  });
  it("has a row per week with a cell per session, labelled by block", () => {
    const rows = cycleOverview(plan());
    expect(rows).toHaveLength(11);
    expect(rows.map((r) => r.label).slice(0, 6)).toEqual(["Accumulation 1", "Accumulation 2", "Accumulation 3", "Accumulation 4", "Deload", "Intensification 1"]);
    expect(rows.map((r) => r.week)).toEqual([...rows.keys()]);
    expect(rows[4]).toMatchObject({ kind: "deload", blockIndex: 1 });
    expect(rows[0]!.cells.map((c) => c.sessionId)).toEqual(["s1", "s2"]);
  });
  it("shows the main lift's work sets, heaviest set and the session's hard sets", () => {
    const [first, , third] = cycleOverview(plan());
    expect(first!.cells[0]).toEqual({ sessionId: "s1", main: { exerciseId: "squat", sets: 4, reps: 5, weight: 120 }, hardSets: 7 });
    expect(third!.cells[0]!.main).toMatchObject({ sets: 4, reps: 5 });
    expect(third!.cells[0]!.main!.weight).toBeGreaterThan(120);
  });
  it("shows a session without work sets as an empty cell", () => {
    expect(cycleOverview(plan())[0]!.cells[1]).toEqual({ sessionId: "s2", hardSets: 0 });
  });
  it("reads the deload as fewer sets at a lighter load", () => {
    const cell = cycleOverview(plan())[4]!.cells[0]!;
    expect(cell.main).toMatchObject({ sets: 2, reps: 5, weight: 107.5 });
    expect(cell.hardSets).toBeLessThan(7);
  });
  it("reads the test week as the max day's top attempt", () => {
    const row = cycleOverview(plan()).find((r) => r.kind === "test")!;
    expect(row.cells[0]!.main).toMatchObject({ exerciseId: "squat", sets: 1, reps: 1, top: true });
    expect(row.cells[0]!.main!.weight).toBeGreaterThan(130);
  });
  it("rounds loads with the given rounding", () => {
    const rows = cycleOverview(plan(), { round: (_id, kg) => Math.round(kg) });
    expect(Number.isInteger(rows[2]!.cells[0]!.main!.weight)).toBe(true);
  });
});
