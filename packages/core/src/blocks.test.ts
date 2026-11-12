import { describe, expect, it } from "vitest";
import { cyclePosition, plateRound, prescribe, prescribedSession, setBlockWeeks, strengthCycle, weekAt, type Plan, type PlanSession, type Workout } from "./index";

let n = 0;
const cycle = () => strengthCycle(() => `b${++n}`);

const squat: PlanSession = {
  id: "s1",
  name: "Lower",
  exercises: [
    { exerciseId: "squat", sets: [{ reps: 5, weight: 100, kind: "warmup" }, ...Array.from({ length: 4 }, () => ({ reps: 5, weight: 120, rir: 2 }))] },
    { exerciseId: "leg_curl", sets: [{ reps: 10 }, { reps: 10 }, { reps: 10 }] },
  ],
};

const plan = (over: Partial<Plan> = {}): Plan => ({
  id: "p",
  name: "P",
  trainingDays: [1, 3, 5],
  active: true,
  updatedAt: "t",
  sessions: [squat],
  blocks: cycle(),
  ...over,
});

const done = (i: number, over: Partial<Workout> = {}): Workout => ({
  id: `w${i}`,
  planId: "p",
  sessionId: "s1",
  name: "x",
  startedAt: new Date(Date.UTC(2026, 10, 1 + i)).toISOString(),
  endedAt: new Date(Date.UTC(2026, 10, 1 + i, 1)).toISOString(),
  exercises: [],
  ...over,
});
const many = (k: number) => Array.from({ length: k }, (_, i) => done(i));
const normals = (s: PlanSession, ex = 0) => s.exercises[ex]!.sets.filter((x) => !x.kind || x.kind === "normal");

describe("strength cycle", () => {
  it("is 11 weeks: 4 + 1 + 3 + 1 + 1 + 1", () => {
    const c = cycle();
    expect(c.map((b) => b.weeks)).toEqual([4, 1, 3, 1, 1, 1]);
    expect(c.reduce((a, b) => a + b.weeks, 0)).toBe(11);
    expect(new Set(c.map((b) => b.id)).size).toBe(6);
  });
  it("clamps block weeks to 1 to 8 and leaves other blocks alone", () => {
    const c = cycle();
    expect(setBlockWeeks(c, c[0]!.id, 12)[0]!.weeks).toBe(8);
    expect(setBlockWeeks(c, c[0]!.id, 0)[0]!.weeks).toBe(1);
    expect(setBlockWeeks(c, c[0]!.id, 6).map((b) => b.weeks)).toEqual([6, 1, 3, 1, 1, 1]);
    expect(c[0]!.weeks).toBe(4);
  });
  it("finds the block at a week of the cycle", () => {
    const c = cycle();
    expect(weekAt(c, 3)).toMatchObject({ blockIndex: 0, week: 3 });
    expect(weekAt(c, 4)).toMatchObject({ blockIndex: 1, week: 0 });
    expect(weekAt(c, 7)).toMatchObject({ blockIndex: 2, week: 2 });
    expect(weekAt(c, 11)).toMatchObject({ blockIndex: 0, week: 0 });
    expect(weekAt([], 0)).toBeNull();
  });
});

describe("cyclePosition", () => {
  it("is null without blocks", () => {
    expect(cyclePosition(plan({ blocks: undefined }), many(5))).toBeNull();
    expect(cyclePosition(plan({ blocks: [] }), [])).toBeNull();
  });
  it("counts finished sessions in weeks of the training days", () => {
    expect(cyclePosition(plan(), [])).toMatchObject({ blockIndex: 0, week: 0, cycleWeek: 0, cycle: 1, totalWeeks: 11, weeks: 4 });
    expect(cyclePosition(plan(), many(2))?.week).toBe(0);
    expect(cyclePosition(plan(), many(3))?.week).toBe(1);
    expect(cyclePosition(plan(), many(12))).toMatchObject({ blockIndex: 1, week: 0, cycleWeek: 4 });
    expect(cyclePosition(plan(), many(23))).toMatchObject({ blockIndex: 2, week: 2, cycleWeek: 7 });
  });
  it("repeats the cycle after its last block", () => {
    expect(cyclePosition(plan(), many(33))).toMatchObject({ cycle: 2, cycleWeek: 0, blockIndex: 0 });
    expect(cyclePosition(plan(), many(39))).toMatchObject({ cycle: 2, cycleWeek: 2 });
  });
  it("uses the session count when there are no training days", () => {
    const p = plan({ trainingDays: [], sessions: [squat, { ...squat, id: "s2" }] });
    expect(cyclePosition(p, many(3))?.week).toBe(1);
    expect(cyclePosition(plan({ trainingDays: [], sessions: [] }), many(1))?.week).toBe(1);
  });
  it("ignores unfinished workouts, other plans and workouts before the cycle start", () => {
    const noise = [done(10, { endedAt: undefined }), done(11, { planId: "other" }), done(12, { planId: undefined })];
    expect(cyclePosition(plan(), [...many(3), ...noise])?.week).toBe(1);
    const p = plan({ cycleStart: done(3).startedAt });
    expect(cyclePosition(p, many(6))?.week).toBe(1);
    expect(cyclePosition(p, many(3))?.week).toBe(0);
  });
});

describe("prescribe", () => {
  it("leaves week 1 of accumulation as the template", () => {
    expect(prescribe(squat, "accumulation", 0)).toEqual(squat);
    expect(prescribedSession(plan(), squat, [])).toEqual(squat);
  });
  it("returns the template when the plan has no blocks", () => {
    expect(prescribedSession(plan({ blocks: undefined }), squat, many(30))).toBe(squat);
  });
  it("accumulation: same sets and reps, RIR down every second week, load up with it", () => {
    const w1 = prescribe(squat, "accumulation", 1);
    expect(normals(w1)[0]).toEqual({ reps: 5, weight: 120, rir: 2 });
    const w2 = prescribe(squat, "accumulation", 2);
    expect(normals(w2)).toHaveLength(4);
    expect(normals(w2)[0]).toMatchObject({ reps: 5, rir: 1 });
    // e1RM 120 * (1 + 7/30) = 148; at 5 reps and RIR 1: 148 / 1.2 = 123.3, nearest 2.5 kg.
    expect(normals(w2)[0]!.weight).toBe(122.5);
    expect(normals(prescribe(squat, "accumulation", 3))[0]!.rir).toBe(1);
  });
  it("deload: half the sets, +2 RIR, 90% load, same reps", () => {
    const d = prescribe(squat, "deload", 0);
    expect(normals(d)).toHaveLength(2);
    expect(normals(d)[0]).toEqual({ reps: 5, weight: 107.5, rir: 4 });
    expect(normals(d, 1)).toHaveLength(2);
    expect(normals(d, 1)[0]).toEqual({ reps: 10, rir: 4 });
    expect(prescribe({ ...squat, exercises: [{ exerciseId: "x", sets: [{ reps: 5 }] }] }, "deload", 0).exercises[0]!.sets).toHaveLength(1);
  });
  it("intensification: one set fewer, two reps fewer, heavier; RIR drops after week one", () => {
    const w0 = prescribe(squat, "intensification", 0);
    expect(normals(w0)).toHaveLength(3);
    expect(normals(w0)[0]).toMatchObject({ reps: 3, rir: 2 });
    // 148 / (1 + 5/30) = 126.9, nearest 2.5 kg
    expect(normals(w0)[0]!.weight).toBe(127.5);
    expect(normals(prescribe(squat, "intensification", 1))[0]!.rir).toBe(1);
    expect(normals(w0, 1)).toHaveLength(2);
    expect(normals(w0, 1)[0]).toMatchObject({ reps: 8 });
    expect(normals(w0, 1)[0]!.weight).toBeUndefined();
  });
  it("realization: doubles at RIR 1, one set fewer", () => {
    const r = prescribe(squat, "realization", 0);
    expect(normals(r)).toHaveLength(3);
    expect(normals(r)[0]).toMatchObject({ reps: 2, rir: 1 });
    // 148 / (1 + 3/30) = 134.5, nearest 2.5 kg
    expect(normals(r)[0]!.weight).toBe(135);
  });
  it("never raises reps or invents sets for tiny templates", () => {
    const tiny: PlanSession = { id: "t", name: "t", exercises: [{ exerciseId: "x", sets: [{ reps: 1, weight: 100, rir: 0 }] }] };
    expect(prescribe(tiny, "intensification", 1).exercises[0]!.sets).toEqual([{ reps: 1, weight: 100, rir: 0 }]);
    expect(prescribe(tiny, "realization", 0).exercises[0]!.sets[0]!.reps).toBe(1);
  });
  it("test: the first loaded lift becomes a 91 / 98 / 102% ladder, the rest deload", () => {
    const t = prescribe(squat, "test", 0);
    const ladder = normals(t);
    expect(ladder.map((s) => [s.reps, s.rir])).toEqual([[1, 2], [1, 1], [1, 0]]);
    // e1RM 148: 134.7, 145, 151, nearest 2.5 kg
    expect(ladder.map((s) => s.weight)).toEqual([135, 145, 150]);
    expect(normals(t, 1)).toHaveLength(2);
  });
  it("test: no loads means blank singles on the first lift", () => {
    const blank: PlanSession = { id: "b", name: "b", exercises: [{ exerciseId: "pullup", sets: [{ reps: 8 }, { reps: 8 }] }, { exerciseId: "row", sets: [{ reps: 8 }] }] };
    const t = prescribe(blank, "test", 0);
    expect(t.exercises[0]!.sets).toEqual([{ reps: 1, rir: 2 }, { reps: 1, rir: 1 }, { reps: 1, rir: 0 }]);
    expect(t.exercises[1]!.sets).toHaveLength(1);
  });
  it("keeps warm-up, drop, failure and cool-down sets as they were, in place", () => {
    const mixed: PlanSession = {
      id: "m",
      name: "m",
      exercises: [{ exerciseId: "squat", sets: [{ reps: 8, kind: "warmup" }, { reps: 5, weight: 100 }, { reps: 5, weight: 100 }, { reps: 12, kind: "drop" }, { reps: 15, kind: "failure" }, { reps: 10, kind: "cooldown" }] }],
    };
    for (const kind of ["deload", "intensification", "realization", "test"] as const) {
      const sets = prescribe(mixed, kind, 0).exercises[0]!.sets;
      expect(sets.filter((s) => s.kind).map((s) => s.kind)).toEqual(["warmup", "drop", "failure", "cooldown"]);
      expect(sets[0]!.kind).toBe("warmup");
      expect(sets[sets.length - 1]!.kind).toBe("cooldown");
    }
  });
  it("keeps session id, name and exercise order, and uses the round function", () => {
    const t = prescribe(squat, "deload", 0, (_id, kg) => Math.round(kg));
    expect([t.id, t.name, t.exercises.map((e) => e.exerciseId)]).toEqual(["s1", "Lower", ["squat", "leg_curl"]]);
    expect(normals(t)[0]!.weight).toBe(108);
  });
  it("prescribes from the position: deload week of the cycle", () => {
    expect(normals(prescribedSession(plan(), squat, many(12)))).toHaveLength(2);
  });
});

describe("plateRound", () => {
  it("snaps barbell lifts to the plates and other lifts to 2.5 kg", () => {
    const round = plateRound(20, [{ kg: 20, count: 20 }, { kg: 5, count: 20 }]);
    expect(round("squat", 97)).toBe(90);
    expect(round("leg_curl", 41.4)).toBe(42.5);
  });
});
