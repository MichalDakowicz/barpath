import { describe, expect, it } from "vitest";
import { effortText, newPlan, prefillRow, previousSets, startWorkout, type StoredSet } from "./index";

const set = (id: string, at: string, weight: number, reps: number, workoutId?: string, exerciseId = "squat"): StoredSet => ({
  id,
  exerciseId,
  weight,
  reps,
  at,
  ...(workoutId ? { workoutId } : {}),
});

const log: StoredSet[] = [
  set("a", "2026-10-28T17:00:00Z", 90, 5),
  set("b", "2026-11-01T17:00:00Z", 100, 5, "w1"),
  set("c", "2026-11-01T17:05:00Z", 105, 3, "w1"),
  set("d", "2026-11-01T17:10:00Z", 60, 8, "w1", "bench"),
  set("e", "2026-11-04T17:00:00Z", 110, 2, "w2"),
];

describe("previousSets", () => {
  it("returns the last earlier workout's sets for the exercise, in order", () => {
    expect(previousSets(log, "squat", "w2").map((s) => s.id)).toEqual(["b", "c"]);
  });
  it("groups sets logged without a workout by day", () => {
    expect(previousSets(log.slice(0, 1), "squat", "w2").map((s) => s.id)).toEqual(["a"]);
  });
  it("is empty for a lift never done", () => {
    expect(previousSets(log, "deadlift", "w2")).toEqual([]);
  });
});

describe("prefillRow", () => {
  it("doesn't take a work set's weight from a warm-up", () => {
    const plan = [{ reps: 2, weight: 80, kind: "warmup" as const }, { reps: 5 }];
    expect(prefillRow(plan, [], [], 1, 20).weight).toBe(20);
    const warm = { exerciseId: "bench", weight: 80, reps: 2, at: "2026-01-01T10:00:00Z", kind: "warmup" as const };
    expect(prefillRow(plan, [warm], [], 1, 20).weight).toBe(20);
  });

  const previous = previousSets(log, "squat", "w2");
  it("uses the plan target first", () => {
    expect(prefillRow([{ reps: 8, weight: 80, rir: 2 }], [], previous, 0, 20)).toEqual({ weight: 80, reps: 8, rir: 2, kind: undefined });
  });
  it("without a target weight, carries what was lifted earlier in this workout", () => {
    expect(prefillRow([{ reps: 5 }, { reps: 5 }], [set("x", "t", 102.5, 5)], previous, 1, 20)).toMatchObject({ weight: 102.5, reps: 5 });
  });
  it("otherwise takes the same set from last time", () => {
    expect(prefillRow([{ reps: 5 }, { reps: 3 }], [], previous, 1, 20)).toMatchObject({ weight: 105, reps: 3 });
    expect(prefillRow([], [], previous, 5, 20)).toMatchObject({ weight: 105, reps: 3 });
  });
  it("follows an earlier set's planned weight when a set leaves it blank", () => {
    expect(prefillRow([{ reps: 5, weight: 60 }, { reps: 5 }], [], [], 1, 20)).toMatchObject({ weight: 60 });
  });
  it("starts a new lift at the bar", () => {
    expect(prefillRow([{ reps: 5 }], [], [], 0, 15)).toEqual({ weight: 15, reps: 5, rir: undefined, kind: undefined });
  });
});

describe("startWorkout", () => {
  it("copies the session so edits don't touch the plan", () => {
    const plan = newPlan("p", "s", "now");
    plan.sessions[0]!.exercises.push({ exerciseId: "squat", sets: [{ reps: 5 }] });
    const w = startWorkout("w", "2026-11-05T10:00:00Z", plan, plan.sessions[0]);
    w.exercises[0]!.sets.push({ reps: 1 });
    expect(plan.sessions[0]!.exercises[0]!.sets).toHaveLength(1);
    expect(w).toMatchObject({ planId: "p", sessionId: "s", name: "Day A" });
  });
});

describe("effortText", () => {
  it("shows RPE or reps in reserve", () => {
    expect(effortText(8, "rpe")).toBe("RPE 8");
    expect(effortText(8.5, "rir")).toBe("1.5 RIR");
  });
});
