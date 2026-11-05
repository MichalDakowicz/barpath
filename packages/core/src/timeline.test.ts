import { describe, expect, it } from "vitest";
import { prTimeline, setRecords, type LoggedSet } from "./index";

// The old replay: every set against all the sets before it.
function reference(sets: LoggedSet[]) {
  const sorted = [...sets].sort((a, b) => a.at.localeCompare(b.at));
  return sorted.flatMap((s, i) => setRecords(sorted.slice(0, i), s).map((h) => ({ ...h, set: s })));
}

function randomLog(n: number, seed = 1): LoggedSet[] {
  let x = seed;
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const lifts = ["squat", "bench", "deadlift", "ohp"];
  const kinds = [undefined, undefined, undefined, "warmup", "failure"] as const;
  return Array.from({ length: n }, (_, i) => ({
    exerciseId: lifts[Math.floor(rnd() * lifts.length)]!,
    weight: Math.round((40 + rnd() * 160) / 2.5) * 2.5,
    reps: 1 + Math.floor(rnd() * 14),
    ...(rnd() < 0.5 ? { rpe: 6 + Math.floor(rnd() * 9) / 2 } : {}),
    ...(kinds[Math.floor(rnd() * kinds.length)] ? { kind: kinds[Math.floor(rnd() * kinds.length)] } : {}),
    ...(rnd() < 0.8 ? { workoutId: "w" } : {}),
    ...(rnd() < 0.05 ? { skipped: true } : {}),
    at: new Date(Date.UTC(2025, 0, 1) + Math.floor(i / 3) * 864e5 + (i % 3) * 6e4).toISOString(),
  }));
}

describe("prTimeline", () => {
  it("matches the full replay on a random log", () => {
    for (const seed of [1, 7, 42]) {
      const log = randomLog(600, seed);
      expect(prTimeline(log)).toEqual(reference(log));
    }
  });

  it("handles years of training quickly", () => {
    const log = randomLog(20000);
    const t = performance.now();
    prTimeline(log);
    expect(performance.now() - t).toBeLessThan(500);
  });
});
