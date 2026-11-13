import { describe, expect, it } from "vitest";
import { durationLabel, historyEntries, splitSkipped, workoutSummaryText, type StoredSet, type Workout } from "./index";

const set = (id: string, at: string, over: Partial<StoredSet> = {}): StoredSet => ({ id, exerciseId: "squat", weight: 100, reps: 5, at, ...over });
const workout = (id: string, startedAt: string, endedAt?: string): Workout => ({ id, name: "Push", startedAt, endedAt, exercises: [] });

describe("historyEntries", () => {
  const w1 = workout("w1", "2026-01-01T10:00:00Z", "2026-01-01T10:52:00Z");
  const sets = [
    set("a", "2026-01-01T10:05:00Z", { workoutId: "w1" }),
    set("b", "2026-01-01T10:10:00Z", { workoutId: "w1", exerciseId: "bench" }),
    set("c", "2026-01-01T10:15:00Z", { workoutId: "w1", skipped: true }),
    set("d", "2026-01-02T08:00:00Z"),
    set("e", "2025-12-30T08:00:00Z", { workoutId: "gone" }),
  ];
  const out = historyEntries(sets, [w1]);

  it("lists workouts and standalone sets newest first", () => {
    expect(out.map((e) => (e.kind === "workout" ? e.workout.id : e.set.id))).toEqual(["d", "w1", "e"]);
  });

  it("groups a workout's exercises in the order first done", () => {
    const w = out.find((e) => e.kind === "workout");
    if (w?.kind !== "workout") throw new Error("expected a workout");
    expect(w.exercises.map((e) => [e.exerciseId, e.sets.map((s) => s.id)])).toEqual([["squat", ["a", "c"]], ["bench", ["b"]]]);
    expect(w.summary).toEqual({ sets: 2, skipped: 1, volume: 1000, minutes: 52 });
  });

  it("formats the summary", () => {
    expect(workoutSummaryText({ sets: 2, skipped: 1, volume: 2350, minutes: 65 })).toBe("2 sets · 2,350 kg · 1 h 05 min · 1 skipped");
    expect(workoutSummaryText({ sets: 1, skipped: 0, volume: 100 })).toBe("1 set · 100 kg");
    expect(durationLabel(5)).toBe("5 min");
  });
});

describe("splitSkipped", () => {
  it("separates exercises with a logged set from fully skipped ones", () => {
    const ex = (exerciseId: string, flags: boolean[]) => {
      const sets = flags.map((skipped, i) => set(`${exerciseId}${i}`, "2026-01-01T10:00:00Z", { exerciseId, skipped }));
      return { exerciseId, sets, done: sets.filter((s) => !s.skipped), skipped: sets.filter((s) => s.skipped) };
    };
    const { logged, skippedOnly } = splitSkipped([ex("squat", [false, true]), ex("bench", [true, true])]);
    expect(logged.map((e) => [e.exerciseId, e.skipped.length])).toEqual([["squat", 1]]);
    expect(skippedOnly).toEqual(["bench"]);
  });
});
