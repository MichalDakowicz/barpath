import { describe, expect, it } from "vitest";
import { plateMath, platesFor, recentSessions, setPlateCount, STANDARD_PLATES, stepLoad, warmupSets, type StoredSet } from "./index";

const home = [
  { kg: 15, count: 2 },
  { kg: 10, count: 2 },
  { kg: 5, count: 4 },
];

describe("plates", () => {
  it("finds exact loads that greedy misses", () => {
    // Greedy takes the 20 for 25 kg a side and gets stuck; 15 + 10 builds it.
    const odd = [{ kg: 20, count: 2 }, { kg: 15, count: 2 }, { kg: 10, count: 2 }];
    expect(platesFor(70, 20, odd)).toEqual({ total: 70, perSide: [15, 10] });
    expect(platesFor(80, 20, home)).toEqual({ total: 80, perSide: [15, 10, 5] });
    expect(plateMath(80, 20, [{ kg: 15, count: 2 }, { kg: 10, count: 4 }]).total).toBe(70);
  });

  it("says when a weight can't be loaded", () => {
    expect(platesFor(101, 20)).toBeNull();
    expect(platesFor(20, 20)).toEqual({ total: 20, perSide: [] });
  });

  it("steps to the next loadable weight", () => {
    expect(stepLoad(100, 1)).toBe(102.5);
    expect(stepLoad(100, -1)).toBe(97.5);
    expect(stepLoad(20, -1)).toBe(20);
    expect(stepLoad(60, 1, 20, home)).toBe(70);
  });

  it("edits plate counts", () => {
    expect(setPlateCount(home, 2.5, 2)[3]).toEqual({ kg: 2.5, count: 2 });
    expect(setPlateCount(home, 5, 0)).toHaveLength(2);
    expect(STANDARD_PLATES[0]?.kg).toBe(25);
  });
});

describe("warmupSets", () => {
  it("ramps from the empty bar in loadable steps", () => {
    expect(warmupSets(100, 20)).toEqual([
      { reps: 10, weight: 20, kind: "warmup" },
      { reps: 5, weight: 40, kind: "warmup" },
      { reps: 3, weight: 60, kind: "warmup" },
      { reps: 2, weight: 80, kind: "warmup" },
    ]);
  });

  it("drops steps that round to the same weight or reach the work weight", () => {
    expect(warmupSets(40, 20).map((s) => s.weight)).toEqual([20, 22.5, 30]);
    expect(warmupSets(20, 20)).toEqual([]);
  });
});

describe("recentSessions", () => {
  const set = (id: string, at: string, workoutId?: string): StoredSet => ({ id, exerciseId: "bench", weight: 80, reps: 5, at, ...(workoutId ? { workoutId } : {}) });
  const log = [
    set("a", "2026-01-01T10:00:00Z", "w1"),
    set("b", "2026-01-01T10:05:00Z", "w1"),
    set("c", "2026-01-03T10:00:00Z"),
    set("d", "2026-01-05T10:00:00Z", "w3"),
    set("e", "2026-01-07T10:00:00Z", "now"),
  ];

  it("groups the last sessions newest first, leaving out this workout", () => {
    const got = recentSessions(log, "bench", "now", 2);
    expect(got.map((g) => g.sets.map((s) => s.id))).toEqual([["d"], ["c"]]);
    expect(recentSessions(log, "bench", "now")[2]?.sets.map((s) => s.id)).toEqual(["a", "b"]);
  });
});
