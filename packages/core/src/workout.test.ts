import { describe, expect, it } from "vitest";
import { bestE1rm, effortText, fromRow, isWorkSet, newPlan, prefillRow, previousSets, prTimeline, startWorkout, targetOf, targetText, toRow, type LoggedSet, type StoredSet } from "./index";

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

describe("targets and skipped sets", () => {
  const set = (weight: number, reps: number, extra: Partial<LoggedSet> = {}): LoggedSet => ({ exerciseId: "squat", weight, reps, at: "2026-11-05T10:00:00Z", ...extra });

  it("takes the plan's target and describes a miss", () => {
    expect(targetOf({ reps: 5, weight: 100, rir: 2 })).toEqual({ weight: 100, reps: 5, rir: 2 });
    expect(targetOf(undefined)).toBeUndefined();
    expect(targetText(set(100, 5, { target: { weight: 100, reps: 5 } }), "rpe")).toBe("on target");
    expect(targetText(set(100, 4, { target: { weight: 100, reps: 5, rir: 2 } }), "rir")).toBe("target 100 × 5 @ 2 RIR");
    expect(targetText(set(100, 5, { rpe: 9.5, target: { weight: 100, reps: 5, rir: 2 } }), "rpe")).toBe("target 100 × 5 @ RPE 8");
    expect(targetText(set(100, 5), "rpe")).toBeNull();
  });

  it("keeps skipped sets out of records and the e1RM", () => {
    const skipped = set(200, 5, { skipped: true });
    expect(isWorkSet(skipped)).toBe(false);
    expect(bestE1rm([set(100, 5), skipped])).toBeCloseTo(116.67, 1);
    expect(prTimeline([set(100, 5, { workoutId: "w" }), { ...skipped, at: "2026-11-06T10:00:00Z", workoutId: "w" }])).toEqual([]);
  });

  it("round-trips through the server row", () => {
    const s = { ...set(100, 4, { target: { weight: 100, reps: 5, rir: 2 }, skipped: true }), id: "a" };
    expect(fromRow(toRow(s))).toEqual(s);
    expect(fromRow({ ...toRow(s), target_weight: "100.00", target_rir: "2.0" }).target).toEqual({ weight: 100, reps: 5, rir: 2 });
  });
});
