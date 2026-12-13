import { describe, expect, it } from "vitest";
import type { Checkin } from "./checkin";
import { readinessCopy, readinessForDay, readinessScore, type Baseline, type ReadinessSample } from "./readiness";

const day = "2026-11-24";
const baseline = (kind: Baseline["kind"], mean: number, sd: number): Baseline => ({
  kind, metric_kind: kind, mean, sd, n: 14, source: "watch",
  window_end: "2026-11-23", computed_at: "2026-11-24T03:30:00Z",
});
const sleep = baseline("sleep_min", 450, 45);
const hrv = baseline("hrv_rmssd", 50, 5);
const rhr = baseline("rhr", 64, 4);

describe("readinessScore", () => {
  it("uses the chosen weights and favorable directions when all parts exist", () => {
    const result = readinessScore({
      baselines: [hrv, rhr, sleep], today: { hrv: 55, rhr: 60, sleepMin: 495 },
      checkin: { stress: 1, fatigue: 1 },
    })!;
    expect(result.parts.map(({ kind, z, weight }) => ({ kind, z, weight }))).toEqual([
      { kind: "hrv_rmssd", z: 1, weight: 0.35 },
      { kind: "rhr", z: 1, weight: 0.20 },
      { kind: "sleep_min", z: 1, weight: 0.25 },
      { kind: "checkin", z: 1, weight: 0.20 },
    ]);
    expect(result.score).toBe(75);
  });

  it("drops missing readings and readings without a baseline, scaling the remaining weights", () => {
    const result = readinessScore({
      baselines: [sleep, hrv], today: { sleepMin: 340, rhr: 60 }, checkin: { stress: 4, fatigue: 3 },
    })!;
    expect(result.parts.map((p) => p.kind)).toEqual(["sleep_min", "checkin"]);
    expect(result.parts.map((p) => p.weight)).toEqual([25 / 45, 20 / 45]);
    expect(result).toMatchObject({ score: 19, verdict: "lighter", reason: "slept 5h40, stress 4" });
    expect(readinessCopy(result)).toBe("Take it lighter: drop a set or 5% (slept 5h40, stress 4).");
  });

  it("returns normal at baseline and a PR verdict for unusually low resting HR", () => {
    const normal = readinessScore({ baselines: [sleep], today: { sleepMin: 450 } })!;
    expect(normal).toMatchObject({ score: 50, verdict: "normal", reason: "slept 7h30" });
    expect(readinessCopy(normal)).toBe("Normal day: train as planned.");
    const pr = readinessScore({ baselines: [rhr], today: { rhr: 56 } })!;
    expect(pr).toMatchObject({ score: 100, verdict: "pr", reason: "resting heart rate below usual" });
    expect(readinessCopy(pr)).toBe("Good day for a PR attempt.");
  });

  it("caps high sleep and uses a finite SD floor when readings have been identical", () => {
    const long = readinessScore({ baselines: [sleep], today: { sleepMin: 720 } })!;
    expect(long.parts[0]?.z).toBe(1);
    const unchanged = readinessScore({ baselines: [{ ...rhr, sd: 0 }], today: { rhr: 64 } })!;
    expect(unchanged).toMatchObject({ score: 50, reason: "resting heart rate at usual" });
    const short = readinessScore({ baselines: [{ ...sleep, sd: 0 }], today: { sleepMin: 449 } })!;
    expect(short).toMatchObject({ score: 48, verdict: "normal" });
  });

  it("uses available check-in ratings alone and always gives actionable training copy", () => {
    const result = readinessScore({ baselines: [], today: {}, checkin: { fatigue: 5 } })!;
    expect(result).toMatchObject({ score: 25, verdict: "lighter", reason: "fatigue 5" });
    for (const stress of [1, 2, 3, 4, 5] as const) {
      const scored = readinessScore({ baselines: [], today: {}, checkin: { stress } })!;
      expect(readinessCopy(scored)).not.toMatch(/don['’]t train|skip training/i);
    }
  });

  it("returns null if the inputs cannot form any part", () => {
    expect(readinessScore({ baselines: [], today: {} })).toBeNull();
    expect(readinessScore({ baselines: [sleep], today: { sleepMin: NaN }, checkin: {} })).toBeNull();
    expect(readinessScore({ baselines: [], today: { sleepMin: 450 }, checkin: { sleptHours: 8 } })).toBeNull();
  });
});

describe("readinessForDay", () => {
  const sample = (kind: ReadinessSample["kind"], value: number, source = "watch"): ReadinessSample => ({
    day, kind, value, source, device: "Watch A", updated_at: "2026-11-24T07:00:00+00:00",
  });
  const checkin: Checkin = { id: "c", day, sleepH: 5.5, soreness: {}, updatedAt: day };

  it("uses today's sleep from the baseline source and otherwise uses the manual estimate", () => {
    const otherSleep = sample("sleep_min", 430, "other-watch");
    const yesterday = { ...sample("sleep_min", 460), day: "2026-11-23" };
    expect(readinessForDay(day, [sleep], [otherSleep, yesterday], checkin)?.parts[0]?.value).toBe(330);
    expect(readinessForDay(day, [sleep], [otherSleep, sample("sleep_min", 470)], checkin)?.parts[0]?.value).toBe(470);
  });

  it("selects the same signal as the RHR baseline and latest daily reading from that source", () => {
    const asleepRhr: Baseline = { ...rhr, metric_kind: "rhr_sleep" };
    const newer = { ...sample("rhr_sleep", 67), device: "Watch B", updated_at: "2026-11-24T07:05:00+00:00" };
    const samples = [sample("rhr", 56), sample("rhr_sleep", 63), sample("rhr_sleep", 40, "other-watch"), newer];
    expect(readinessForDay(day, [asleepRhr], samples)?.parts[0]?.value).toBe(67);
    expect(readinessForDay(day, [rhr], samples)?.parts[0]?.value).toBe(56);
  });

  it("ignores a baseline that includes the day being scored and a check-in from another day", () => {
    expect(readinessForDay(day, [{ ...sleep, window_end: day }], [sample("sleep_min", 470)])).toBeNull();
    expect(readinessForDay(day, [], [], { ...checkin, day: "2026-11-23", stress: 2 })).toBeNull();
  });
});
