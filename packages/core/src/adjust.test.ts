import { beforeAll, describe, expect, it } from "vitest";
import {
  DELOAD_SUMMARY_PREFIX,
  RESTORE_SUMMARY_PREFIX,
  adjustmentProposal,
  alreadyProposed,
  displaySummary,
  exerciseFromRow,
  lastDeload,
  plannedVolume,
  setLibrary,
  weeklyAdjustment,
  type AdjustInput,
  type LoggedChange,
  type Plan,
  type PlanBlock,
  type PlanSession,
  type PlanSet,
  type SessionFeedback,
  type Workout,
} from "./index";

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
const block = (kind: PlanBlock["kind"], weeks: number): PlanBlock => ({ id: `${kind}${weeks}`, kind, weeks });
const ACCUMULATION = [block("accumulation", 4), block("deload", 1)];
/** A plan with blocks (strength mode) unless told otherwise. */
const plan = (over: Partial<Plan> = {}): Plan => ({ id: "p", name: "P", trainingDays: [1], active: true, updatedAt: "t", sessions: [session()], blocks: ACCUMULATION, ...over });
const sizePlan = (sessions: PlanSession[]): Plan => ({ id: "p", name: "P", trainingDays: [1], active: true, updatedAt: "t", sessions });

// Local calendar weeks; week 0 starts on Monday 2 Nov 2026.
const day = (week: number, d = 0, hour = 10) => new Date(2026, 10, 2 + week * 7 + d, hour);
const done = (week: number, d = 0, over: Partial<Workout> = {}): Workout => ({ id: `w${week}-${d}`, planId: "p", sessionId: "s1", name: "x", startedAt: day(week, d).toISOString(), endedAt: day(week, d, 11).toISOString(), exercises: [], ...over });
const row = (workoutId: string, muscle: SessionFeedback["muscle"], extra: Partial<SessionFeedback> = {}): SessionFeedback => ({ id: `${workoutId}-${muscle}`, workoutId, muscle, createdAt: "t", updatedAt: "t", ...extra });
const logged = (summary: string, status: string, at: Date, extra: Partial<LoggedChange> = {}): LoggedChange => ({ kind: "plan", status, summary, planId: "p", before: [session()], at: at.toISOString(), updatedAt: at.toISOString(), ...extra });

const input = (over: Partial<AdjustInput> = {}): AdjustInput => ({
  plan: plan(),
  workouts: [done(0)],
  feedback: [],
  landmarks: [],
  profile: { experience: "1to3" },
  changes: [],
  now: day(1, 2),
  ...over,
});
const chest = (r: ReturnType<typeof weeklyAdjustment>) => r?.changes.find((c) => c.muscle === "chest");
const workSets = (s: PlanSession[], id: string) => s[0]!.exercises.find((e) => e.exerciseId === id)!.sets.filter((x) => x.kind !== "warmup").length;

describe("weeklyAdjustment: feedback rules", () => {
  it("is null without feedback from last week's workouts of this plan", () => {
    expect(weeklyAdjustment(input())).toBeNull();
    expect(weeklyAdjustment(input({ feedback: [row("w0-0", "overall", { performance: 1 })] }))).toBeNull();
    expect(weeklyAdjustment(input({ workouts: [done(0, 0, { planId: "other" })], feedback: [row("w0-0", "chest", { pump: 0, workload: 0, soreness: 0 })] }))).toBeNull();
    expect(weeklyAdjustment(input({ workouts: [done(1)], feedback: [row("w1-0", "chest", { pump: 0, workload: 0, soreness: 0 })] }))).toBeNull();
  });

  it("adds two sets for a low pump and an easy workload, to the accessories with the fewest sets", () => {
    const r = weeklyAdjustment(input({ feedback: [row("w0-0", "chest", { pump: 0, workload: 0, soreness: 1 })] }))!;
    expect(chest(r)).toMatchObject({ delta: 2 });
    expect(r.deload).toBe(false);
    expect(r.week).toBe("2026-11-02");
    expect(workSets(r.sessions, "incline_db")).toBe(4);
    expect(workSets(r.sessions, "cable_fly")).toBe(4);
    expect(workSets(r.sessions, "bench")).toBe(4);
    expect(r.summary).toBe("Sets a week, from last week's feedback: Chest +2. (week 2026-11-02)");
    expect(displaySummary(r.summary)).toBe("Sets a week, from last week's feedback: Chest +2.");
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

  it("never adds sets while soreness is unanswered, but may still cut", () => {
    expect(weeklyAdjustment(input({ feedback: [row("w0-0", "chest", { pump: 0, workload: 0 })] }))).toBeNull();
    expect(chest(weeklyAdjustment(input({ feedback: [row("w0-0", "chest", { pump: 1, workload: 2 })] }))!)?.delta).toBe(-1);
  });

  it("changes nothing for a great pump, and is null then", () => {
    expect(weeklyAdjustment(input({ feedback: [row("w0-0", "chest", { pump: 2, workload: 1, soreness: 0 })] }))).toBeNull();
  });

  it("holds when the answers are incomplete", () => {
    expect(weeklyAdjustment(input({ feedback: [row("w0-0", "chest", { pump: 0, soreness: 0 })] }))).toBeNull();
  });

  it("averages pump and takes the worst workload and soreness over a week's sessions", () => {
    const workouts = [done(0, 0), done(0, 2)];
    const r = weeklyAdjustment(input({ workouts, feedback: [row("w0-0", "chest", { pump: 0, workload: 0, soreness: 0 }), row("w0-2", "chest", { pump: 1, workload: 1 })] }))!;
    expect(chest(r)?.delta).toBe(1);
    const sore = weeklyAdjustment(input({ workouts, feedback: [row("w0-0", "chest", { pump: 0, workload: 0 }), row("w0-2", "chest", { soreness: 2 })] }))!;
    expect(chest(sore)?.delta).toBe(-1);
  });

  it("ignores muscles the plan doesn't train", () => {
    expect(weeklyAdjustment(input({ feedback: [row("w0-0", "calves", { pump: 0, workload: 0, soreness: 0 })] }))).toBeNull();
  });
});

describe("weeklyAdjustment: once per week", () => {
  const fb = [row("w0-0", "chest", { pump: 0, workload: 0, soreness: 0 })];

  it("is null again for a week that has a proposal of any status, but not for another plan", () => {
    const r = weeklyAdjustment(input({ feedback: fb }))!;
    for (const status of ["proposed", "applied", "rejected", "undone"]) {
      expect(weeklyAdjustment(input({ feedback: fb, changes: [logged(r.summary, status, day(1, 2))] }))).toBeNull();
    }
    expect(weeklyAdjustment(input({ feedback: fb, changes: [logged(r.summary, "applied", day(1, 2), { planId: "other" })] }))).not.toBeNull();
    expect(alreadyProposed([logged(r.summary, "rejected", day(1, 2))], "p", r.week)).toBe(true);
    expect(alreadyProposed([logged(r.summary, "rejected", day(1, 2))], "p", "2026-11-09")).toBe(false);
    expect(alreadyProposed([logged("Plan: something the coach wrote (week 2026-11-02)", "applied", day(1, 2))], "p", r.week)).toBe(false);
  });
});

describe("weeklyAdjustment: which exercises change", () => {
  it("leaves the main lifts of a plan with blocks alone: the starter lifts and the first exercise", () => {
    const only = plan({ sessions: [{ id: "s1", name: "Bench", exercises: [{ exerciseId: "bench", sets: sets(4) }] }] });
    expect(weeklyAdjustment(input({ plan: only, feedback: [row("w0-0", "chest", { pump: 0, workload: 0, soreness: 0 })] }))).toBeNull();
    const first = plan({ sessions: [{ id: "s1", name: "x", exercises: [{ exerciseId: "incline_db", sets: sets(3) }, { exerciseId: "cable_fly", sets: sets(3) }] }] });
    const r = weeklyAdjustment(input({ plan: first, feedback: [row("w0-0", "chest", { pump: 1, workload: 1, soreness: 0 })] }))!;
    expect(r.sessions[0]!.exercises.map((e) => e.sets.length)).toEqual([3, 4]);
  });

  it("changes every lift in a plan without blocks", () => {
    const r = weeklyAdjustment(input({ plan: sizePlan([session(3, 5, 5)]), feedback: [row("w0-0", "chest", { pump: 1, workload: 2 })] }))!;
    expect(chest(r)?.delta).toBe(-1);
    expect(workSets(r.sessions, "incline_db") + workSets(r.sessions, "cable_fly") + workSets(r.sessions, "bench")).toBe(12);
  });

  it("never takes an exercise below one set and never past six", () => {
    const thin = plan({ sessions: [session(4, 1, 1, 3)] });
    expect(weeklyAdjustment(input({ plan: thin, feedback: [row("w0-0", "chest", { pump: 1, workload: 2 })] }))).toBeNull();
    const full = plan({ sessions: [session(4, 6, 6)] });
    expect(weeklyAdjustment(input({ plan: full, feedback: [row("w0-0", "chest", { pump: 0, workload: 0, soreness: 0 })] }))).toBeNull();
  });

  it("copies the last hard set as a normal set and keeps the warm-ups", () => {
    const withDrop = plan({ sessions: [{ id: "s1", name: "x", exercises: [{ exerciseId: "bench", sets: sets(1) }, { exerciseId: "cable_fly", sets: [{ reps: 12, weight: 20, kind: "warmup" }, { reps: 12, weight: 20 }, { reps: 10, weight: 25, kind: "failure" }] }] }] });
    const r = weeklyAdjustment(input({ plan: withDrop, feedback: [row("w0-0", "chest", { pump: 1, workload: 1, soreness: 0 })] }))!;
    expect(r.sessions[0]!.exercises[1]!.sets).toEqual([{ reps: 12, weight: 20, kind: "warmup" }, { reps: 12, weight: 20 }, { reps: 10, weight: 25, kind: "failure" }, { reps: 10, weight: 25 }]);
  });

  it("does not touch the plan it was given", () => {
    const p = plan();
    const before = JSON.stringify(p.sessions);
    weeklyAdjustment(input({ plan: p, feedback: [row("w0-0", "chest", { pump: 0, workload: 0, soreness: 0 })] }));
    expect(JSON.stringify(p.sessions)).toBe(before);
  });
});

describe("weeklyAdjustment: MEV and MRV", () => {
  it("stops at the lifter's MRV", () => {
    const fb = [row("w0-0", "chest", { pump: 0, workload: 0, soreness: 0 })];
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

describe("weeklyAdjustment: blocks", () => {
  const good = [row("w0-0", "chest", { pump: 0, workload: 0, soreness: 0 })];

  it("only adds sets after an accumulation week", () => {
    expect(weeklyAdjustment(input({ plan: plan({ blocks: [block("deload", 1), block("accumulation", 3)] }), feedback: good }))).toBeNull();
    expect(weeklyAdjustment(input({ plan: plan({ blocks: [block("intensification", 1), block("accumulation", 3)] }), feedback: good }))).toBeNull();
    expect(weeklyAdjustment(input({ plan: plan({ blocks: [block("accumulation", 3)] }), feedback: good }))).not.toBeNull();
  });

  it("still cuts after a deload week, without proposing another deload", () => {
    const strained = [row("w0-0", "chest", { workload: 2 }), row("w0-0", "triceps", { soreness: 2 })];
    const r = weeklyAdjustment(input({ plan: plan({ blocks: [block("deload", 1), block("accumulation", 3)] }), feedback: strained }))!;
    expect(r.deload).toBe(false);
    expect(chest(r)?.delta).toBe(-1);
  });

  it("proposes no early deload in the block's own deload or test week", () => {
    const strained = [row("w0-0", "chest", { workload: 2 }), row("w0-0", "triceps", { soreness: 2 })];
    for (const kind of ["deload", "test"] as const) {
      const r = weeklyAdjustment(input({ plan: plan({ blocks: [block("accumulation", 1), block(kind, 1), block("accumulation", 3)] }), feedback: strained }))!;
      expect(r.deload).toBe(false);
    }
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
    expect(r.summary).toMatch(new RegExp(`^${DELOAD_SUMMARY_PREFIX} sets a week`));
  });

  it("is not triggered by half the muscles", () => {
    expect(weeklyAdjustment(input({ feedback: [row("w0-0", "chest", { workload: 2 }), row("w0-0", "triceps", { pump: 1, workload: 1 })] }))!.deload).toBe(false);
  });

  it("comes after last week's last two sessions went worse than expected, not older ones", () => {
    const workouts = [done(0, 0), done(0, 2)];
    const ok = row("w0-0", "chest", { pump: 1, workload: 1, soreness: 0 });
    const worse = (id: string) => row(id, "overall", { performance: 0 });
    expect(weeklyAdjustment(input({ workouts, feedback: [ok, worse("w0-0"), worse("w0-2")] }))!.deload).toBe(true);
    expect(weeklyAdjustment(input({ workouts, feedback: [ok, worse("w0-0"), row("w0-2", "overall", { performance: 1 })] }))!.deload).toBe(false);
    expect(weeklyAdjustment(input({ workouts, feedback: [ok, worse("w0-0")] }))!.deload).toBe(false);
    const older = [done(-1, 3), done(0, 0)];
    expect(weeklyAdjustment(input({ workouts: older, feedback: [ok, worse("w-1-3"), worse("w0-0")] }))!.deload).toBe(false);
  });
});

describe("weeklyAdjustment: Size ramp", () => {
  const chestPlan = (a: number, b: number, c: number) => sizePlan([{ id: "s1", name: "Push", exercises: [{ exerciseId: "bench", sets: sets(a) }, { exerciseId: "incline_db", sets: sets(b) }, { exerciseId: "cable_fly", sets: sets(c) }] }]);
  const fine = (w: number) => [row(`w${w}-0`, "chest", { pump: 1, workload: 1, soreness: 0 })];

  it("follows the ramp from MEV toward MRV, at most two sets a week", () => {
    // MEV 6 and MRV 18: the second ramp week is at 9, the third at 12.
    expect(weeklyAdjustment(input({ plan: chestPlan(3, 3, 3), workouts: [done(0)], feedback: fine(0), now: day(1, 2) }))).toBeNull();
    const w2 = weeklyAdjustment(input({ plan: chestPlan(3, 3, 3), workouts: [done(0), done(1)], feedback: [...fine(0), ...fine(1)], now: day(2, 2) }))!;
    expect(chest(w2)?.delta).toBe(2);
    expect(w2.changes[0]!.reason).toMatch(/ramp from 6 toward 18/);
  });

  it("starts counting at the first week with feedback, not at older workouts", () => {
    const old = [done(-5), done(-4), done(-3), done(-2)];
    const r = weeklyAdjustment(input({ plan: chestPlan(3, 3, 2), workouts: [...old, done(0)], feedback: fine(0), now: day(1, 2) }))!;
    expect(chest(r)?.delta).toBe(1);
  });

  it("holds the ramp for a great pump and backs off when strained", () => {
    const base = { plan: chestPlan(3, 3, 3), workouts: [done(0), done(1)], now: day(2, 2) };
    expect(weeklyAdjustment(input({ ...base, feedback: [...fine(0), row("w1-0", "chest", { pump: 2, workload: 1, soreness: 0 })] }))).toBeNull();
    expect(chest(weeklyAdjustment(input({ ...base, feedback: [...fine(0), row("w1-0", "chest", { pump: 1, workload: 2 })] }))!)?.delta).toBe(-1);
  });

  it("schedules a deload after the five ramp weeks, even when feedback is good", () => {
    const workouts = [0, 1, 2, 3, 4].map((w) => done(w));
    const r = weeklyAdjustment(input({ plan: chestPlan(3, 3, 3), workouts, feedback: [...fine(0), ...fine(4)], now: day(5, 2) }))!;
    expect(r.deload).toBe(true);
    expect(r.changes[0]!.reason).toBe("scheduled deload");
    expect(r.summary).toMatch(/Planned deload\. \(week 2026-11-30\)$/);
  });

  it("adds nothing from the feedback of a deload week", () => {
    const workouts = [0, 1, 2, 3, 4, 5].map((w) => done(w));
    expect(weeklyAdjustment(input({ plan: chestPlan(3, 3, 3), workouts, feedback: [...fine(0), ...fine(5)], now: day(6, 2) }))).toBeNull();
  });
});

describe("deload restore", () => {
  const normal = plan({ sessions: [session()] });
  const deloadedSessions = (): PlanSession[] => JSON.parse(JSON.stringify(weeklyAdjustment(input({ feedback: [row("w0-0", "chest", { workload: 2 }), row("w0-0", "triceps", { soreness: 2 })] }))!.sessions));
  const earlyRow = (status = "applied", at = day(1, 2)) => logged(weeklyAdjustment(input({ feedback: [row("w0-0", "chest", { workload: 2 }), row("w0-0", "triceps", { soreness: 2 })] }))!.summary, status, day(1, 2), { before: normal.sessions, updatedAt: at.toISOString() });
  const restoreAt = { workouts: [done(0), done(1, 4)], now: day(2, 3) };
  const run = (over: Partial<AdjustInput> = {}) => weeklyAdjustment(input({ ...restoreAt, plan: plan({ sessions: deloadedSessions() }), changes: [earlyRow()], ...over }));

  it("finds the latest applied deload of the plan, unless a restore of any status came after", () => {
    const d = earlyRow();
    expect(lastDeload([d], "p")).toEqual({ before: normal.sessions, appliedAt: day(1, 2).toISOString(), scheduled: false });
    expect(lastDeload([d], "other")).toBeNull();
    expect(lastDeload([earlyRow("undone")], "p")).toBeNull();
    expect(lastDeload([earlyRow("proposed")], "p")).toBeNull();
    for (const status of ["applied", "rejected", "undone", "proposed"]) {
      expect(lastDeload([d, logged(`${RESTORE_SUMMARY_PREFIX}: back to your normal sets (Chest +2). (week 2026-11-09)`, status, day(2, 3))], "p")).toBeNull();
    }
    expect(lastDeload([logged("Sets a week, from last week's feedback: Chest +1. (week 2026-11-09)", "applied", day(2, 0)), d], "p")?.appliedAt).toBe(d.updatedAt);
  });

  it("restores the set counts a week after the accept, ahead of a normal adjustment", () => {
    const r = run({ feedback: [row("w1-4", "chest", { pump: 0, workload: 0, soreness: 0 })] })!;
    expect(r.deload).toBe(false);
    expect(r.summary).toMatch(/^Deload done: back to your normal sets/);
    expect(r.summary).toMatch(/\(week 2026-11-09\)$/);
    expect(r.changes.map((c) => [c.muscle, c.delta])).toEqual([["chest", 2], ["triceps", 1]]);
    expect(plannedVolume(r.sessions)).toEqual(plannedVolume(normal.sessions));
  });

  it("proposes nothing else until the week is over or without a workout since", () => {
    expect(run({ now: day(1, 5) })).toBeNull();
    expect(run({ now: day(2, 0) })).toBeNull();
    expect(run({ workouts: [done(0)] })).toBeNull();
  });

  it("does not repeat once a restore is stored, even a rejected one", () => {
    const r = run()!;
    expect(run({ changes: [earlyRow(), logged(r.summary, "rejected", day(2, 3))] })).toBeNull();
  });

  it("keeps new exercises and skips ones that are already back", () => {
    const current = deloadedSessions();
    current[0]!.exercises.push({ exerciseId: "pushdown", sets: sets(1) });
    const r = run({ plan: plan({ sessions: current }) })!;
    expect(r.sessions[0]!.exercises).toHaveLength(5);
    expect(weeklyAdjustment(input({ ...restoreAt, changes: [earlyRow()] }))).toBeNull();
  });

  it("starts the next ramp at MEV after a scheduled deload", () => {
    const old = plan({ blocks: undefined, sessions: [session(4, 6, 5, 3)] });
    const scheduled = logged(`${DELOAD_SUMMARY_PREFIX} sets a week: Chest −8. Planned deload. (week 2026-11-02)`, "applied", day(1, 2), { before: old.sessions });
    const half = sizeOf(old.sessions);
    const r = weeklyAdjustment(input({ ...restoreAt, plan: plan({ blocks: undefined, sessions: half }), changes: [scheduled] }))!;
    expect(plannedVolume(r.sessions).chest).toBe(6);
    expect(r.changes[0]!.reason).toBe("a new ramp starts at MEV");
    expect(r.changes[0]!.delta).toBeLessThan(0);
  });
});

/** Every exercise cut to half its sets, rounded up, as a deload leaves them. */
const sizeOf = (sessions: PlanSession[]): PlanSession[] =>
  sessions.map((s) => ({ ...s, exercises: s.exercises.map((e) => ({ ...e, sets: e.sets.slice(0, Math.max(1, Math.ceil(e.sets.filter((x) => x.kind !== "warmup").length / 2)) + e.sets.filter((x) => x.kind === "warmup").length) })) }));

describe("adjustmentProposal", () => {
  it("is a plan change in the shape the coach's proposals use", () => {
    const p = plan();
    const r = weeklyAdjustment(input({ plan: p, feedback: [row("w0-0", "chest", { pump: 0, workload: 0, soreness: 0 })] }))!;
    expect(adjustmentProposal(p, r)).toEqual({ kind: "plan", status: "proposed", summary: r.summary, plan_id: "p", before: p.sessions, after: r.sessions });
  });
});
