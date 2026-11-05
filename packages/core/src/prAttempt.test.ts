import { describe, expect, it } from "vitest";
import { maxDayPlan, prReadiness, STANDARD_PLATES, type LoggedSet } from "./index";

const NOW = Date.parse("2026-11-05T12:00:00Z");
const squat = (weight: number, reps: number, at: string): LoggedSet => ({ exerciseId: "squat", weight, reps, at });

describe("prReadiness", () => {
  const rested = [squat(140, 3, "2026-11-01T10:00:00Z")];
  const verdict = (sleepHours?: number, sleepScore?: number, sets = rested) => prReadiness({ sleepHours, sleepScore, sets }, NOW).verdict;

  it("says go for 7–9 h and a good score after a few rest days", () => {
    expect(verdict(8, 85)).toBe("go");
    expect(verdict(9)).toBe("go");
  });

  it("judges sleep both ways: too little and too much", () => {
    expect(verdict(5.5)).toBe("wait");
    expect(verdict(6.5)).toBe("careful");
    expect(verdict(10)).toBe("careful");
    expect(verdict(12, 90)).toBe("wait");
  });

  it("holds back on a fair or poor score", () => {
    expect(verdict(8, 70)).toBe("careful");
    expect(verdict(8, 55)).toBe("wait");
  });

  it("ignores out-of-range input and says why", () => {
    const r = prReadiness({ sleepHours: 8, sleepScore: 140, sets: rested }, NOW);
    expect(r.verdict).toBe("careful");
    expect(r.reasons.map((x) => x.text)).toContain("Sleep score goes from 0 to 100.");
    expect(verdict(30)).toBe("careful");
    expect(verdict(-1, 85)).toBe("careful");
  });

  it("is careful without sleep data or right after training the lift", () => {
    expect(verdict()).toBe("careful");
    const r = prReadiness({ sleepHours: 8, sets: [squat(140, 3, "2026-11-04T18:00:00Z")] }, NOW);
    expect(r.verdict).toBe("careful");
    expect(r.reasons[0]?.text).toMatch(/yesterday/);
  });

  it("wants a week between heavy singles and a few sessions after a long break", () => {
    const heavy = [squat(150, 3, "2026-10-20T10:00:00Z"), squat(170, 1, "2026-11-01T10:00:00Z")];
    expect(prReadiness({ sleepHours: 8, sets: heavy }, NOW).reasons[0]?.text).toMatch(/went heavy 4 days ago/);
    expect(prReadiness({ sleepHours: 8, sets: [squat(140, 3, "2026-10-01T10:00:00Z")] }, NOW).reasons[0]?.text).toMatch(/haven't trained this lift in 35 days/);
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
