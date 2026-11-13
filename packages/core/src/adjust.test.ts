import { beforeAll, describe, expect, it } from "vitest";
import { adjustmentProposal, isAdjustmentSummary, exerciseFromRow, lastDeload, plannedVolume, setLibrary, weeklyAdjustment, type AdjustInput, type Plan, type PlanSession, type PlanSet, type SessionFeedback, type Workout } from "./index";

const lib = (id: string, muscle: string) => exerciseFromRow({ id, name: id, short_name: id, accent: "orange", equipment: null, primary_muscles: [muscle], movement_pattern: null, is_compound: false });
beforeAll(() => setLibrary([lib("incline_db", "chest"), lib("cable_fly", "chest"), lib("pushdown", "triceps")]));

const sets = (n: number, extra: Partial<PlanSet> = {}): PlanSet[] => Array.from({ length: n }, () => ({ reps: 10, weight: 20, ...extra }));
const session = (bench = 4, incline = 3, fly = 3, pushdown = 3): PlanSession => ({
  id: "s1",
  name: "Push",
  exercises: [
    { exerciseId: "bench", sets: [{ reps: 5, weight: 60, kind: "warmup" }, ...sets(bench, { reps: 5, weight: 100 })] },
    { exerciseId: "incline_db", sets: sets(incline) },
    { exerciseId: "cable_fly", sets: sets(fly) },
    { exerciseId: "pushdown", sets: sets(pushdown) },
  ],
});
const plan = (over: Partial<Plan> = {}): Plan => ({ id: "p", name: "P", trainingDays: [1], active: true, updatedAt: "t", sessions: [session()], ...over });

// Local calendar weeks; week 0 starts on Monday 2 Nov 2026.
const day = (week: number, d = 0, hour = 10) => new Date(2026, 10, 2 + week * 7 + d, hour);
const done = (week: number, d = 0, over: Partial<Workout> = {}): Workout => ({ id: `w${week}-${d}`, planId: "p", sessionId: "s1", name: "x", startedAt: day(week, d).toISOString(), endedAt: day(week, d, 11).toISOString(), exercises: [], ...over });
const row = (workoutId: string, muscle: SessionFeedback["muscle"], extra: Partial<SessionFeedback> = {}): SessionFeedback => ({ id: `${workoutId}-${muscle}`, workoutId, muscle, createdAt: "t", updatedAt: "t", ...extra });

const input = (over: Partial<AdjustInput> = {}): AdjustInput => ({
  plan: plan(),
  workouts: [done(0)],
  feedback: [],
  landmarks: [],
  profile: { goal: "hybrid", experience: "1to3" },
  now: day(1, 2),
  ...over,
});
const chest = (r: ReturnType<typeof weeklyAdjustment>) => r?.changes.find((c) => c.muscle === "chest");
const workSets = (s: PlanSession[], id: string) => s[0]!.exercises.find((e) => e.exerciseId === id)!.sets.filter((x) => x.kind !== "warmup").length;

describe("weeklyAdjustment: feedback rules", () => {
  it("is null without feedback from last week's workouts of this plan", () => {
    expect(weeklyAdjustment(input())).toBeNull();
    expect(weeklyAdjustment(input({ feedback: [row("w0-0", "overall", { performance: 1 })] }))).toBeNull();
    expect(weeklyAdjustment(input({ workouts: [done(0, 0, { planId: "other" })], feedback: [row("w0-0", "chest", { pump: 0, workload: 0 })] }))).toBeNull();
    expect(weeklyAdjustment(input({ workouts: [done(1)], feedback: [row("w1-0", "chest", { pump: 0, workload: 0 })] }))).toBeNull();
  });

  it("adds two sets for a low pump and an easy workload, to the accessories with the fewest sets", () => {
    const r = weeklyAdjustment(input({ feedback: [row("w0-0", "chest", { pump: 0, workload: 0, soreness: 1 })] }))!;
    expect(chest(r)).toMatchObject({ delta: 2 });
    expect(r.deload).toBe(false);
    expect(r.week).toBe("2026-11-02");
    expect(workSets(r.sessions, "incline_db")).toBe(4);
    expect(workSets(r.sessions, "cable_fly")).toBe(4);
    expect(workSets(r.sessions, "bench")).toBe(4);
    expect(r.summary).toBe("Sets a week, from last week's feedback: Chest +2.");
  });

  it("adds one set when pump and workload are fine", () => {
    const r = weeklyAdjustment(input({ feedback: [row("w0-0", "chest", { pump: 1, workload: 1, soreness: 0 })] }))!;
    expect(chest(r)?.delta).toBe(1);
    expect(plannedVolume(r.sessions).chest).toBe(11);
  });

  it("drops a set from the exercise with the most when still sore or the workload was too much", () => {
    for (const extra of [{ pump: 2, workload: 1, soreness: 2 }, { pump: 1, workload: 2 }] as const) {
      const r = weeklyAdjustment(input({ plan: plan({ sessions: [session(4, 5, 3)] }), feedback: [row("w0-0", "chest", extra)] }))!;
      expect(chest(r)?.delta).toBe(-1);
      expect(workSets(r.sessions, "incline_db")).toBe(4);
      expect(workSets(r.sessions, "cable_fly")).toBe(3);
    }
  });

  it("changes nothing for a great pump, and is null then", () => {
    expect(weeklyAdjustment(input({ feedback: [row("w0-0", "chest", { pump: 2, workload: 1, soreness: 0 })] }))).toBeNull();
  });

  it("holds when the answers are incomplete", () => {
    expect(weeklyAdjustment(input({ feedback: [row("w0-0", "chest", { pump: 0 })] }))).toBeNull();
  });

  it("averages pump and takes the worst workload and soreness over a week's sessions", () => {
    const workouts = [done(0, 0), done(0, 2)];
    const r = weeklyAdjustment(input({ workouts, feedback: [row("w0-0", "chest", { pump: 0, workload: 0 }), row("w0-2", "chest", { pump: 1, workload: 1 })] }))!;
    expect(chest(r)?.delta).toBe(1);
    const sore = weeklyAdjustment(input({ workouts, feedback: [row("w0-0", "chest", { pump: 0, workload: 0 }), row("w0-2", "chest", { soreness: 2 })] }))!;
    expect(chest(sore)?.delta).toBe(-1);
  });

  it("ignores muscles the plan doesn't train", () => {
    expect(weeklyAdjustment(input({ feedback: [row("w0-0", "calves", { pump: 0, workload: 0 })] }))).toBeNull();
  });
});

describe("weeklyAdjustment: which exercises change", () => {
  it("leaves main lifts alone in a strength or hybrid plan", () => {
    const only = plan({ sessions: [{ id: "s1", name: "Bench", exercises: [{ exerciseId: "bench", sets: sets(4) }] }] });
    expect(weeklyAdjustment(input({ plan: only, feedback: [row("w0-0", "chest", { pump: 0, workload: 0 })] }))).toBeNull();
  });

  it("changes every lift in a Size plan", () => {
    const r = weeklyAdjustment(input({ profile: { goal: "hypertrophy", experience: "1to3" }, plan: plan({ sessions: [session(3, 5, 5)] }), feedback: [row("w0-0", "chest", { pump: 1, workload: 2 })] }))!;
    expect(chest(r)?.delta).toBe(-1);
    expect(workSets(r.sessions, "incline_db") + workSets(r.sessions, "cable_fly") + workSets(r.sessions, "bench")).toBe(12);
  });

  it("never takes an exercise below one set and never past six", () => {
    const thin = plan({ sessions: [session(4, 1, 1, 3)] });
    expect(weeklyAdjustment(input({ plan: thin, feedback: [row("w0-0", "chest", { pump: 1, workload: 2 })] }))).toBeNull();
    const full = plan({ sessions: [session(4, 6, 6)] });
    expect(weeklyAdjustment(input({ plan: full, feedback: [row("w0-0", "chest", { pump: 0, workload: 0 })] }))).toBeNull();
  });

  it("copies the last hard set as a normal set and keeps the warm-ups", () => {
    const withDrop = plan({ sessions: [{ id: "s1", name: "x", exercises: [{ exerciseId: "cable_fly", sets: [{ reps: 12, weight: 20, kind: "warmup" }, { reps: 12, weight: 20 }, { reps: 10, weight: 25, kind: "failure" }] }] }] });
    const r = weeklyAdjustment(input({ plan: withDrop, feedback: [row("w0-0", "chest", { pump: 1, workload: 1 })] }))!;
    expect(r.sessions[0]!.exercises[0]!.sets).toEqual([{ reps: 12, weight: 20, kind: "warmup" }, { reps: 12, weight: 20 }, { reps: 10, weight: 25, kind: "failure" }, { reps: 10, weight: 25 }]);
  });

  it("does not touch the plan it was given", () => {
    const p = plan();
    const before = JSON.stringify(p.sessions);
    weeklyAdjustment(input({ plan: p, feedback: [row("w0-0", "chest", { pump: 0, workload: 0 })] }));
    expect(JSON.stringify(p.sessions)).toBe(before);
  });
});

describe("weeklyAdjustment: MEV and MRV", () => {
  it("stops at the lifter's MRV", () => {
    const fb = [row("w0-0", "chest", { pump: 0, workload: 0 })];
    expect(chest(weeklyAdjustment(input({ landmarks: [{ muscle: "chest", mrv: 11 }], feedback: fb }))!)?.delta).toBe(1);
    expect(weeklyAdjustment(input({ landmarks: [{ muscle: "chest", mrv: 10 }], feedback: fb }))).toBeNull();
  });

  it("doesn't cut below MEV, and doesn't pull a plan that sits under it back up", () => {
    const fb = [row("w0-0", "chest", { soreness: 2 })];
    expect(weeklyAdjustment(input({ landmarks: [{ muscle: "chest", mev: 10 }], feedback: fb }))).toBeNull();
    expect(weeklyAdjustment(input({ landmarks: [{ muscle: "chest", mev: 14, mrv: 20 }], feedback: fb }))).toBeNull();
    expect(chest(weeklyAdjustment(input({ landmarks: [{ muscle: "chest", mev: 9 }], feedback: fb }))!)?.delta).toBe(-1);
  });
});

describe("weeklyAdjustment: deload", () => {
  const strained = [row("w0-0", "chest", { workload: 2 }), row("w0-0", "triceps", { soreness: 2 })];

  it("halves the accessories when most muscles were strained, and keeps the main lifts", () => {
    const r = weeklyAdjustment(input({ feedback: strained }))!;
    expect(r.deload).toBe(true);
    expect(workSets(r.sessions, "bench")).toBe(4);
    expect(workSets(r.sessions, "incline_db")).toBe(2);
    expect(workSets(r.sessions, "cable_fly")).toBe(2);
    expect(workSets(r.sessions, "pushdown")).toBe(2);
    expect(r.changes.map((c) => [c.muscle, c.delta])).toEqual([["chest", -2], ["triceps", -1]]);
    expect(r.summary).toMatch(/^Deload week/);
  });

  it("is not triggered by half the muscles", () => {
    expect(weeklyAdjustment(input({ feedback: [row("w0-0", "chest", { workload: 2 }), row("w0-0", "triceps", { pump: 1, workload: 1 })] }))!.deload).toBe(false);
  });

  it("comes after two sessions in a row that went worse than expected", () => {
    const workouts = [done(0, 0), done(0, 2)];
    const ok = row("w0-0", "chest", { pump: 1, workload: 1 });
    const worse = (id: string) => row(id, "overall", { performance: 0 });
    expect(weeklyAdjustment(input({ workouts, feedback: [ok, worse("w0-0"), worse("w0-2")] }))!.deload).toBe(true);
    expect(weeklyAdjustment(input({ workouts, feedback: [ok, worse("w0-0"), row("w0-2", "overall", { performance: 1 })] }))!.deload).toBe(false);
    expect(weeklyAdjustment(input({ workouts, feedback: [ok, worse("w0-0")] }))!.deload).toBe(false);
  });
});

describe("weeklyAdjustment: Size ramp", () => {
  const size = { goal: "hypertrophy", experience: "1to3" } as const;
  // Chest is 3 + 3 + 3 = 9 sets; MEV 6 and MRV 18 put the second ramp week at 9 and the third at 12.
  const lowChest = plan({ sessions: [{ id: "s1", name: "Push", exercises: [{ exerciseId: "bench", sets: sets(3) }, { exerciseId: "incline_db", sets: sets(3) }, { exerciseId: "cable_fly", sets: sets(3) }] }] });
  const fine = (w: number) => [row(`w${w}-0`, "chest", { pump: 1, workload: 1 })];

  it("follows the ramp from MEV to MRV while feedback is positive", () => {
    expect(weeklyAdjustment(input({ profile: size, plan: lowChest, workouts: [done(0)], feedback: fine(0), now: day(1, 2) }))).toBeNull();
    const w3 = weeklyAdjustment(input({ profile: size, plan: lowChest, workouts: [done(0), done(1)], feedback: fine(1), now: day(2, 2) }))!;
    expect(chest(w3)?.delta).toBe(3);
    expect(w3.changes[0]!.reason).toMatch(/ramp from 6 toward 18/);
  });

  it("holds the ramp for a great pump and backs off when strained", () => {
    const base = { profile: size, plan: lowChest, workouts: [done(0), done(1)], now: day(2, 2) };
    expect(weeklyAdjustment(input({ ...base, feedback: [row("w1-0", "chest", { pump: 2, workload: 1 })] }))).toBeNull();
    expect(chest(weeklyAdjustment(input({ ...base, feedback: [row("w1-0", "chest", { pump: 1, workload: 2 })] }))!)?.delta).toBe(-1);
  });

  it("schedules a deload after the five ramp weeks, even when feedback is good", () => {
    const workouts = [0, 1, 2, 3, 4].map((w) => done(w));
    const r = weeklyAdjustment(input({ profile: size, plan: lowChest, workouts, feedback: fine(4), now: day(5, 2) }))!;
    expect(r.deload).toBe(true);
    expect(r.changes[0]!.reason).toBe("scheduled deload");
  });

  it("uses the plan's own blocks when it has them", () => {
    const blocks = [{ id: "a", kind: "accumulation" as const, weeks: 2 }, { id: "d", kind: "deload" as const, weeks: 1 }];
    const r = weeklyAdjustment(input({ profile: size, plan: { ...lowChest, blocks }, workouts: [done(0), done(1)], feedback: fine(1), now: day(2, 2) }))!;
    expect(r.deload).toBe(true);
  });
});

describe("adjustmentProposal", () => {
  it("is a plan change in the shape the coach's proposals use", () => {
    const p = plan();
    const r = weeklyAdjustment(input({ plan: p, feedback: [row("w0-0", "chest", { pump: 0, workload: 0 })] }))!;
    expect(adjustmentProposal(p, r)).toEqual({ kind: "plan", status: "proposed", summary: r.summary, plan_id: "p", before: p.sessions, after: r.sessions });
  });
});

describe("deload restore", () => {
  const normal = plan({ sessions: [session()] });
  const deloaded = (): PlanSession[] => JSON.parse(JSON.stringify(weeklyAdjustment(input({ feedback: [row("w0-0", "chest", { workload: 2 }), row("w0-0", "triceps", { soreness: 2 })] }))!.sessions));
  const change = (summary: string, at: Date, extra = {}) => ({ kind: "plan", status: "applied", summary, before: normal.sessions, at: at.toISOString(), ...extra });
  const deloadSummary = () => weeklyAdjustment(input({ feedback: [row("w0-0", "chest", { workload: 2 }), row("w0-0", "triceps", { soreness: 2 })] }))!.summary;

  it("finds the latest applied deload, unless a restore or an undo came after", () => {
    const d = change(deloadSummary(), day(1, 2));
    expect(lastDeload([d])).toEqual({ before: normal.sessions, appliedAt: d.at });
    expect(lastDeload([change(deloadSummary(), day(1, 2), { status: "undone" })])).toBeNull();
    expect(lastDeload([change(deloadSummary(), day(1, 2), { status: "proposed" })])).toBeNull();
    expect(lastDeload([d, change("Deload done: back to your normal sets (Chest +2).", day(2, 0))])).toBeNull();
    expect(lastDeload([change("Sets a week, from last week's feedback: Chest +1.", day(2, 0)), d])?.appliedAt).toBe(d.at);
  });

  it("restores the set counts once the calendar week is over, ahead of a normal adjustment", () => {
    const r = weeklyAdjustment(input({ plan: plan({ sessions: deloaded() }), now: day(2, 1), lastDeload: { before: normal.sessions, appliedAt: day(1, 2).toISOString() }, feedback: [row("w1-0", "chest", { pump: 0, workload: 0 })], workouts: [done(1)] }))!;
    expect(r.deload).toBe(false);
    expect(r.summary).toMatch(/^Deload done: back to your normal sets/);
    expect(r.changes.map((c) => [c.muscle, c.delta])).toEqual([["chest", 2], ["triceps", 1]]);
    expect(plannedVolume(r.sessions)).toEqual(plannedVolume(normal.sessions));
  });

  it("waits within the same week and under seven days", () => {
    const base = { plan: plan({ sessions: deloaded() }), lastDeload: { before: normal.sessions, appliedAt: day(1, 0).toISOString() } };
    expect(weeklyAdjustment(input({ ...base, now: day(1, 5) }))).toBeNull();
  });

  it("restores after seven days even in the same week of the calendar", () => {
    const r = weeklyAdjustment(input({ plan: plan({ sessions: deloaded() }), lastDeload: { before: normal.sessions, appliedAt: day(0, 6, 8).toISOString() }, now: day(1, 6, 9) }));
    expect(r?.deload).toBe(false);
  });

  it("keeps new exercises and skips ones that are already back", () => {
    const current = deloaded();
    current[0]!.exercises.push({ exerciseId: "pushdown", sets: sets(1) });
    const r = weeklyAdjustment(input({ plan: plan({ sessions: current }), now: day(2, 1), lastDeload: { before: normal.sessions, appliedAt: day(1, 2).toISOString() } }))!;
    expect(r.sessions[0]!.exercises).toHaveLength(5);
    expect(weeklyAdjustment(input({ now: day(2, 1), lastDeload: { before: normal.sessions, appliedAt: day(1, 2).toISOString() } }))).toBeNull();
  });

  it("tells adjustment summaries from the coach's", () => {
    expect(isAdjustmentSummary("Sets a week, from last week's feedback: Chest +1.")).toBe(true);
    expect(isAdjustmentSummary("Deload week, sets a week: Chest −2.")).toBe(true);
    expect(isAdjustmentSummary("Deload done: back to your normal sets (Chest +2).")).toBe(true);
    expect(isAdjustmentSummary("Swap bench for incline")).toBe(false);
  });
});
