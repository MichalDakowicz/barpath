import { describe, expect, it } from "vitest";
import { feedbackFromRow, feedbackToRow, sorenessDue, type SessionFeedback, type Workout } from "./index";

const fb = (id: string, workoutId: string, muscle: SessionFeedback["muscle"], extra: Partial<SessionFeedback> = {}): SessionFeedback => ({ id, workoutId, muscle, createdAt: `2026-11-05T12:00:0${id}.000Z`, updatedAt: "t", ...extra });
const workout = (id: string, endedAt: string): Workout => ({ id, name: "x", startedAt: endedAt, endedAt, exercises: [] });

describe("feedback rows", () => {
  it("round-trips, leaving unanswered columns out", () => {
    const row = { id: "a", workout_id: "w", muscle: "chest", pump: 2, workload: null, performance: null, soreness: 0, created_at: "c", updated_at: "u" };
    const f = feedbackFromRow(row);
    expect(f).toEqual({ id: "a", workoutId: "w", muscle: "chest", pump: 2, soreness: 0, createdAt: "c", updatedAt: "u" });
    expect(feedbackToRow(f)).toEqual({ id: "a", workout_id: "w", muscle: "chest", pump: 2, workload: null, performance: null, soreness: 0 });
  });
  it("drops answers outside 0 to 2", () => expect(feedbackFromRow({ id: "a", workout_id: "w", muscle: "abs", pump: 7, workload: null, performance: null, soreness: null, created_at: "c", updated_at: "u" }).pump).toBeUndefined());
});

describe("sorenessDue", () => {
  const now = new Date(2026, 10, 6, 9);
  const yesterday = new Date(2026, 10, 5, 18).toISOString();
  const ws = [workout("w1", yesterday)];

  it("is the muscles of yesterday's workout with no soreness answer yet", () => {
    const due = sorenessDue(ws, [fb("1", "w1", "chest"), fb("2", "w1", "back", { soreness: 1 }), fb("3", "w1", "triceps"), fb("4", "w1", "overall", { performance: 1 })], now);
    expect(due?.workout.id).toBe("w1");
    expect(due?.muscles).toEqual(["chest", "triceps"]);
  });
  it("includes answered muscles when asked to, for editing", () => {
    const due = sorenessDue(ws, [fb("1", "w1", "chest", { soreness: 0 }), fb("2", "w1", "back")], now, true);
    expect(due?.muscles).toEqual(["chest", "back"]);
  });
  it("is null once answered, when the workout has no feedback, or on any other day", () => {
    expect(sorenessDue(ws, [fb("1", "w1", "chest", { soreness: 0 })], now)).toBeNull();
    expect(sorenessDue(ws, [], now)).toBeNull();
    expect(sorenessDue(ws, [fb("1", "w1", "chest")], new Date(2026, 10, 5, 23))).toBeNull();
    expect(sorenessDue(ws, [fb("1", "w1", "chest")], new Date(2026, 10, 7, 9))).toBeNull();
  });
  it("ignores unfinished workouts and takes the latest finished one", () => {
    const open: Workout = { id: "w0", name: "x", startedAt: yesterday, exercises: [] };
    const later = workout("w2", new Date(2026, 10, 5, 21).toISOString());
    const f = [fb("1", "w0", "chest"), fb("2", "w1", "back"), fb("3", "w2", "quads")];
    expect(sorenessDue([open, ...ws, later], f, now)?.workout.id).toBe("w2");
    expect(sorenessDue([open], f, now)).toBeNull();
  });
});
