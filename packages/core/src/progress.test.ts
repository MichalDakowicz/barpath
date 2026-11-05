import { describe, expect, it } from "vitest";
import { byDay, bySet, daySummary, daysAgo, e1rmSeries, nextLift, prsOf, prText, prTimeline, summarize, when, type LoggedSet } from "./index";

// Sets done in a workout: the first one at a rep count has nothing to beat.
const s = (exerciseId: string, at: string, weight: number, reps = 5): LoggedSet => ({ exerciseId, weight, reps, at, workoutId: "w" });

describe("prTimeline / summarize", () => {
  const log = [s("squat", "2026-01-01T10:00:00Z", 100), s("squat", "2026-01-08T10:00:00Z", 105), s("bench", "2026-01-02T10:00:00Z", 80)];

  it("skips the first set of a lift and records later PRs", () => {
    const kinds = prTimeline(log).map((p) => `${p.set.exerciseId}:${p.kind}`);
    expect(kinds).toEqual(["squat:rep", "squat:e1rm"]);
  });

  it("orders lifts strongest first with their last PR", () => {
    const [top, second] = summarize(log);
    expect(top?.exerciseId).toBe("squat");
    expect(top?.lastPr?.kind).toBe("e1rm");
    expect(second?.lastPr).toBeNull();
  });
});

describe("prsOf / prText", () => {
  const log = [s("squat", "2026-01-01T10:00:00Z", 100), s("squat", "2026-01-08T10:00:00Z", 105), s("squat", "2026-01-15T10:00:00Z", 102.5)];

  it("checks a set only against the sets done before it", () => {
    expect(prsOf(log, log[0]!)).toEqual([]);
    expect(prsOf(log, log[1]!).map((h) => h.kind)).toEqual(["rep", "e1rm"]);
    expect(prsOf(log, log[2]!)).toEqual([]);
  });

  it("names the record with the old best", () => {
    const [rep, est] = prsOf(log, log[1]!);
    expect(prText(rep!)).toBe("5-rep PR · 105 kg · was 100");
    expect(prText(est!)).toBe("e1RM · 122.5 kg · was 116.5");
    expect(prText({ kind: "1rm", value: 140, previous: null })).toBe("1RM · 140 kg");
  });
});

describe("e1rmSeries", () => {
  it("keeps the best estimate per day and ignores high-rep sets", () => {
    const pts = e1rmSeries([s("squat", "2026-01-01T10:00:00Z", 100), s("squat", "2026-01-01T11:00:00Z", 90), s("squat", "2026-01-02T10:00:00Z", 60, 15)]);
    expect(pts).toHaveLength(1);
    expect(pts[0]?.value).toBeCloseTo(116.67, 1);
  });
});

describe("byDay", () => {
  it("groups newest day first, sets in the order done", () => {
    const days = byDay([s("squat", "2026-01-01T10:00:00Z", 1), s("squat", "2026-01-02T09:00:00Z", 2), s("squat", "2026-01-02T08:00:00Z", 3)]);
    expect(days.map(([d, list]) => [d, list.map((x) => x.weight)])).toEqual([["2026-01-02", [3, 2]], ["2026-01-01", [1]]]);
  });
});

describe("nextLift", () => {
  it("picks a main lift never trained, else the one trained longest ago", () => {
    expect(nextLift([]).ex.id).toBe("squat");
    const all = ["squat", "bench", "deadlift", "ohp"].map((id, i) => s(id, `2026-01-0${4 - i}T10:00:00Z`, 50));
    expect(nextLift(all).ex.id).toBe("ohp");
  });
});

describe("when", () => {
  it("says today, yesterday or N days ago", () => {
    const now = Date.parse("2026-01-10T12:00:00Z");
    expect(when("2026-01-10T08:00:00Z", now)).toBe("today");
    expect(when("2026-01-09T08:00:00Z", now)).toBe("yesterday");
    expect(daysAgo("2026-01-05T12:00:00Z", now)).toBe(5);
  });
});

describe("prTimeline with lifts logged on their own", () => {
  it("records their first mark, but not a workout set's", () => {
    const own: LoggedSet = { exerciseId: "squat", weight: 175, reps: 1, at: "2026-04-24T10:00:00Z" };
    const inWorkout: LoggedSet = { ...own, exerciseId: "bench", workoutId: "w" };
    expect(prTimeline([own, inWorkout]).map((p) => `${p.set.exerciseId}:${p.kind}`)).toEqual(["squat:1rm", "squat:e1rm"]);
  });
});

describe("bySet", () => {
  it("folds a set's records into one entry, weight record first", () => {
    const own: LoggedSet = { exerciseId: "squat", weight: 175, reps: 1, at: "2026-04-24T10:00:00Z" };
    const groups = bySet(prTimeline([own]).reverse());
    expect(groups).toHaveLength(1);
    expect(groups[0]!.hits.map((h) => h.kind)).toEqual(["1rm", "e1rm"]);
  });
});

describe("daySummary", () => {
  it("counts done sets and work volume, and notes skipped ones", () => {
    const at = "2026-11-05T10:00:00Z";
    const day: LoggedSet[] = [
      { exerciseId: "squat", weight: 60, reps: 5, at, kind: "warmup" },
      { exerciseId: "squat", weight: 100, reps: 5, at },
      { exerciseId: "squat", weight: 100, reps: 5, at, skipped: true },
    ];
    expect(daySummary(day)).toBe("2 sets · 500 kg · 1 skipped");
  });
});
