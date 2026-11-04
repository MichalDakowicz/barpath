import { describe, expect, it } from "vitest";
import { lastSession, prefillSet, type LoggedSet } from "./index";

const set = (at: string, weight: number, reps: number, exerciseId = "squat"): LoggedSet => ({ exerciseId, weight, reps, at });

const history: LoggedSet[] = [
  set("2026-10-28T17:00:00Z", 90, 5),
  set("2026-11-01T17:00:00Z", 100, 5),
  set("2026-11-01T17:05:00Z", 105, 3),
  set("2026-11-01T17:10:00Z", 110, 1),
  set("2026-11-02T17:00:00Z", 60, 8, "bench"),
];
const today = "2026-11-04";

describe("lastSession", () => {
  it("returns the latest earlier day of that exercise in order", () => {
    expect(lastSession(history, "squat", today).map((s) => s.weight)).toEqual([100, 105, 110]);
  });
  it("is empty for a lift never trained", () => {
    expect(lastSession(history, "deadlift", today)).toEqual([]);
  });
});

describe("prefillSet", () => {
  it("starts from the first set of the last session", () => {
    expect(prefillSet(history, "squat", today, 20)).toEqual({ weight: 100, reps: 5, source: "last" });
  });
  it("follows the last session while today matches it", () => {
    const done = [...history, set("2026-11-04T17:00:00Z", 100, 5)];
    expect(prefillSet(done, "squat", today, 20)).toEqual({ weight: 105, reps: 3, source: "last" });
  });
  it("repeats today's set once today differs", () => {
    const done = [...history, set("2026-11-04T17:00:00Z", 102.5, 5)];
    expect(prefillSet(done, "squat", today, 20)).toEqual({ weight: 102.5, reps: 5, source: "today" });
  });
  it("repeats the last set after the last session runs out", () => {
    const done = [...history, set("2026-11-04T17:00:00Z", 100, 5), set("2026-11-04T17:05:00Z", 105, 3), set("2026-11-04T17:10:00Z", 110, 1)];
    expect(prefillSet(done, "squat", today, 20)).toEqual({ weight: 110, reps: 1, source: "today" });
  });
  it("starts a new lift at the bar", () => {
    expect(prefillSet(history, "deadlift", today, 15)).toEqual({ weight: 15, reps: 5, source: "new" });
  });
});
