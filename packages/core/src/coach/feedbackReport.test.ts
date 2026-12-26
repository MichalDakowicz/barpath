import { describe, expect, it } from "vitest";
import { exerciseLookup } from "../exercises";
import { COACH_TOOLS } from "./tools";
import { feedbackReport } from "./feedbackReport";

describe("get_feedback", () => {
  it("is a read tool the coach can call", () => expect(COACH_TOOLS.map((t) => t.name)).toContain("get_feedback"));

  it("puts answers in words and counts the last seven days of hard sets against MEV and MRV", () => {
    const now = new Date("2026-11-12T12:00:00Z");
    const set = (exerciseId: string, at: string, extra = {}) => ({ exerciseId, weight: 100, reps: 5, at, ...extra });
    const r = feedbackReport({
      feedback: [{ id: "a", workoutId: "w", muscle: "chest", pump: 0, workload: 2, soreness: 1, createdAt: "2026-11-11T10:00:00Z", updatedAt: "t" }],
      sets: [set("bench", "2026-11-10T10:00:00Z"), set("bench", "2026-11-10T10:05:00Z", { kind: "warmup" }), set("bench", "2026-11-01T10:00:00Z")],
      landmarks: [{ muscle: "chest", mev: 9 }],
      experience: "3to5",
      now,
      lookup: exerciseLookup([]),
    });
    expect(r.feedback).toEqual([{ date: "2026-11-11", muscle: "chest", pump: "low", workload: "too much", performance: undefined, soreness: "a bit" }]);
    expect(r.weekly_sets.find((m) => m.muscle === "chest")).toEqual({ muscle: "chest", sets_last_7_days: 1, mev: 9, mrv: 22 });
    expect(r.weekly_sets).toHaveLength(12);
  });
});
