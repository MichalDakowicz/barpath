import { describe, expect, it } from "vitest";
import { maxDayPlan, prReadiness, STANDARD_PLATES, type LoggedSet } from "./index";

const NOW = Date.parse("2026-11-05T12:00:00Z");
const squat = (weight: number, reps: number, at: string): LoggedSet => ({ exerciseId: "squat", weight, reps, at });

describe("prReadiness", () => {
  const rested = [squat(140, 3, "2026-11-01T10:00:00Z")];

  it("says go after good sleep and a few rest days", () => {
    expect(prReadiness({ sleepHours: 8, sleepScore: 82, sets: rested }, NOW).verdict).toBe("go");
  });

  it("waits after a short or poor night, careful in between", () => {
    expect(prReadiness({ sleepHours: 5.5, sets: rested }, NOW).verdict).toBe("wait");
    expect(prReadiness({ sleepHours: 8, sleepScore: 55, sets: rested }, NOW).verdict).toBe("wait");
    expect(prReadiness({ sleepHours: 6.5, sets: rested }, NOW).verdict).toBe("careful");
  });

  it("is careful without sleep data or right after training the lift", () => {
    expect(prReadiness({ sets: rested }, NOW).verdict).toBe("careful");
    const r = prReadiness({ sleepHours: 8, sets: [squat(140, 3, "2026-11-04T18:00:00Z")] }, NOW);
    expect(r.verdict).toBe("careful");
    expect(r.reasons[0]?.text).toMatch(/yesterday/);
  });
});

describe("maxDayPlan", () => {
  it("builds opener, second and a PR attempt above the best single", () => {
    const plan = maxDayPlan([squat(175, 1, "2026-04-24T10:00:00Z")], 20, STANDARD_PLATES);
    expect(plan?.attempts.map((a) => a.weight)).toEqual([157.5, 170, 177.5]);
    expect(plan?.attempts[2]?.plates).toEqual([25, 25, 25, 2.5, 1.25]);
    expect(plan?.warmups[0]).toEqual({ weight: 20, reps: 10 });
  });

  it("returns null with nothing to estimate from", () => {
    expect(maxDayPlan([], 20, STANDARD_PLATES)).toBeNull();
  });
});
