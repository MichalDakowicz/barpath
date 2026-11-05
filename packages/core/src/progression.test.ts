import { describe, expect, it } from "vitest";
import { applyAdjustment, liveAdjustment, nextLoad, percentFor, planTrend } from "./progression";

describe("percentFor (the RPE table)", () => {
  it.each([
    [6, 5],
    [6.5, 5],
    [7, 2.5],
    [7.5, 2.5],
    [8, 2.5],
    [8.5, 0],
    [9, 0],
    [9.5, -5],
    [10, -5],
  ])("RPE %d gives %d%%", (rpe, pct) => expect(percentFor(rpe)).toBe(pct));
  it("uses the plan's own step at RPE 8", () => expect(percentFor(8, 5)).toBe(5));
});

describe("nextLoad", () => {
  it("rounds to plates without a stall: a rise always loads something heavier", () => {
    expect(nextLoad(100, 6)).toBe(105);
    expect(nextLoad(100, 6, { bar: 20 })).toBe(105);
    // +2.5% of 60 is 61.5: nearest loadable is 60, but a rise must move.
    expect(nextLoad(60, 7, { bar: 20 })).toBeGreaterThan(60);
  });
  it("holds at RPE 8.5-9 and drops at 9.5+", () => {
    expect(nextLoad(100, 9, { bar: 20 })).toBe(100);
    expect(nextLoad(100, 10, { bar: 20 })).toBe(95);
    expect(nextLoad(22.5, 10, { bar: 20 })).toBeLessThan(22.5);
  });
  it("rounds machine and dumbbell loads to a step", () => {
    expect(nextLoad(40, 6, { step: 2 })).toBe(42);
    expect(nextLoad(10, 7, { step: 2.5 })).toBe(12.5);
  });
});

describe("live correction", () => {
  it("leaves a set within one RPE of the target alone", () => {
    expect(liveAdjustment(8, { weight: 100, reps: 5, rpe: 7.5 })).toEqual({ percent: 0, text: null });
    expect(liveAdjustment(8, { weight: 100, reps: 5, rpe: 9 }).percent).toBe(0);
  });
  it("adds weight after an easy set and takes it off after a hard one, capped at 7.5%", () => {
    expect(liveAdjustment(8, { weight: 100, reps: 5, rpe: 6 }).percent).toBe(5);
    expect(liveAdjustment(8, { weight: 100, reps: 5, rpe: 9.5 }).text).toMatch(/heavier/);
    expect(liveAdjustment(8, { weight: 100, reps: 5, rpe: 9.5 }).percent).toBeLessThan(0);
    expect(liveAdjustment(8, { weight: 100, reps: 5, rpe: 4 }).percent).toBe(7.5);
  });
  it("applies the change to the next set", () => {
    expect(applyAdjustment(100, 5, { bar: 20 })).toBe(105);
    expect(applyAdjustment(100, 0, { bar: 20 })).toBe(100);
    expect(applyAdjustment(40, -5, { step: 2.5 })).toBe(37.5);
  });
});

describe("planTrend", () => {
  it("needs 3 sessions in the same direction", () => {
    expect(planTrend([-1, -1.5])).toBeNull();
    expect(planTrend([-1, -1.5, -2])).toBe("up");
    expect(planTrend([1, 1, 1.5])).toBe("down");
    expect(planTrend([-1, 0, -2])).toBeNull();
    expect(planTrend([2, -1, -1, -1.5])).toBe("up");
  });
});
