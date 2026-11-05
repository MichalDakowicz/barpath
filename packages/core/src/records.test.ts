import { describe, expect, it } from "vitest";
import { filterPrs, inPeriod, pointsIn, prTimeline, type LoggedSet } from "./index";

const NOW = Date.parse("2026-06-30T12:00:00Z");
// Sets done in a workout: the first one at a rep count has nothing to beat.
const s = (exerciseId: string, at: string, weight: number, reps = 5): LoggedSet => ({ exerciseId, weight, reps, at, workoutId: "w" });

describe("inPeriod / pointsIn", () => {
  it("keeps everything for all and cuts the rest by days back from now", () => {
    expect(inPeriod("2020-01-01", "all", NOW)).toBe(true);
    expect(inPeriod("2026-06-10", "1m", NOW)).toBe(true);
    expect(inPeriod("2026-05-01", "1m", NOW)).toBe(false);
    expect(inPeriod("2026-05-01", "3m", NOW)).toBe(true);
  });

  it("filters chart points by day", () => {
    const pts = [
      { day: "2025-12-01", value: 100 },
      { day: "2026-06-01", value: 110 },
    ];
    expect(pointsIn(pts, "1m", NOW)).toEqual([{ day: "2026-06-01", value: 110 }]);
    expect(pointsIn(pts, "1y", NOW)).toHaveLength(2);
  });
});

describe("filterPrs", () => {
  const log = [
    s("squat", "2026-01-01T10:00:00Z", 100),
    s("squat", "2026-02-01T10:00:00Z", 105),
    s("squat", "2026-06-20T10:00:00Z", 140, 1),
    s("squat", "2026-06-25T10:00:00Z", 145, 1),
    s("bench", "2026-06-01T10:00:00Z", 80),
    s("bench", "2026-06-15T10:00:00Z", 85),
  ];
  const events = prTimeline(log);

  it("returns every PR newest first with no filter", () => {
    const all = filterPrs(events, { period: "all" }, NOW);
    expect(all).toHaveLength(events.length);
    expect(all[0]?.set.at).toBe("2026-06-25T10:00:00Z");
  });

  it("combines exercise, kind and period", () => {
    const hits = filterPrs(events, { exerciseId: "squat", kind: "1rm", period: "1m" }, NOW);
    expect(hits.map((h) => h.value)).toEqual([145]);
    expect(filterPrs(events, { exerciseId: "bench", period: "all" }, NOW).every((h) => h.set.exerciseId === "bench")).toBe(true);
    expect(filterPrs(events, { exerciseId: "squat", kind: "rep", period: "1m" }, NOW)).toEqual([]);
  });
});
