import { describe, expect, it } from "vitest";
import { blockWeeksRange, cyclePosition, liftLookups, parseBlocks, plateRound, prescribe, prescribedSession, setBlockWeeks, strengthCycle, weekAt, type Plan, type PlanSession, type StoredSet, type Workout } from "./index";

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

// Weeks are local calendar weeks: week 0 starts on Monday 2 Nov 2026.
const day = (week: number, d = 0, hour = 10) => new Date(2026, 10, 2 + week * 7 + d, hour);
const done = (week: number, d = 0, over: Partial<Workout> = {}): Workout => ({
  id: `w${week}-${d}`,
  planId: "p",
  sessionId: "s1",
  name: "x",
  startedAt: day(week, d).toISOString(),
  endedAt: day(week, d, 11).toISOString(),
  exercises: [],
  ...over,
});
/** One finished workout in each of the first `k` weeks. */
const weeks = (k: number) => Array.from({ length: k }, (_, i) => done(i));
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
  const at = (p: Plan, ws: Workout[], week: number, d = 0) => cyclePosition(p, ws, day(week, d));
  it("is null without blocks", () => {
    expect(at(plan({ blocks: undefined }), weeks(5), 5)).toBeNull();
    expect(at(plan({ blocks: [] }), [], 0)).toBeNull();
  });
  it("moves one week for each earlier calendar week with a finished workout", () => {
    expect(at(plan(), [], 0)).toMatchObject({ blockIndex: 0, week: 0, cycleWeek: 0, cycle: 1, totalWeeks: 11, weeks: 4 });
    expect(at(plan(), weeks(1), 1)?.week).toBe(1);
    expect(at(plan(), weeks(4), 4)).toMatchObject({ blockIndex: 1, week: 0, cycleWeek: 4 });
    expect(at(plan(), weeks(9), 9)).toMatchObject({ blockIndex: 4, week: 0, cycleWeek: 9 });
  });
  it("counts two workouts in the same week once", () => {
    const ws = [done(0, 0), done(0, 2), done(0, 4)];
    expect(at(plan(), ws, 1)?.cycleWeek).toBe(1);
  });
  it("does not advance for workouts of the current week until the next week", () => {
    const ws = [done(0), done(1), done(2, 0), done(2, 2)];
    expect(at(plan(), ws, 2, 4)?.cycleWeek).toBe(2);
    expect(at(plan(), ws, 3)?.cycleWeek).toBe(3);
  });
  it("a calendar week without training does not advance the cycle", () => {
    const ws = [done(0), done(1), done(4)];
    expect(at(plan(), ws, 6)?.cycleWeek).toBe(3);
  });
  it("is not moved by changing the training days or the session count", () => {
    const ws = [done(0, 0), done(0, 2), done(1, 0), done(1, 2)];
    const blocks = cycle();
    const before = at(plan({ blocks }), ws, 2);
    expect(at(plan({ blocks, trainingDays: [2] }), ws, 2)).toEqual(before);
    expect(at(plan({ blocks, trainingDays: [], sessions: [squat, { ...squat, id: "s2" }] }), ws, 2)).toEqual(before);
    expect(before?.cycleWeek).toBe(2);
  });
  it("starts the week on Monday, so a Sunday workout belongs to the week before", () => {
    const ws = [done(0, 6)];
    expect(at(plan(), ws, 0, 6)?.cycleWeek).toBe(0);
    expect(at(plan(), ws, 1, 0)?.cycleWeek).toBe(1);
  });
  it("repeats the cycle after its last block", () => {
    expect(at(plan(), weeks(11), 11)).toMatchObject({ cycle: 2, cycleWeek: 0, blockIndex: 0 });
    expect(at(plan(), weeks(13), 13)).toMatchObject({ cycle: 2, cycleWeek: 2 });
  });
  it("ignores unfinished workouts, other plans and workouts before the cycle start", () => {
    const noise = [done(10, 0, { endedAt: undefined }), done(11, 0, { planId: "other" }), done(12, 0, { planId: undefined })];
    expect(at(plan(), [...weeks(1), ...noise], 20)?.cycleWeek).toBe(1);
    const p = plan({ cycleStart: day(2).toISOString() });
    expect(at(p, weeks(4), 4)?.cycleWeek).toBe(2);
    expect(at(p, weeks(2), 4)?.cycleWeek).toBe(0);
  });
});

describe("liftLookups", () => {
  const set = (over: Partial<StoredSet>): StoredSet => ({ id: String(Math.random()), exerciseId: "squat", weight: 100, reps: 5, at: "2026-11-01T10:00:00Z", workoutId: "w1", ...over });
  it("last: the heaviest work set of the last session, with its RIR", () => {
    const { last } = liftLookups([set({ at: "2026-10-01T10:00:00Z", workoutId: "w0", weight: 200 }), set({ weight: 100, rpe: 8 }), set({ weight: 120, rpe: 9 }), set({ weight: 140, kind: "warmup" }), set({ weight: 150, skipped: true })]);
    expect(last("squat")).toEqual({ weight: 120, reps: 5, rir: 1 });
    expect(last("bench_press")).toBeUndefined();
  });
  it("last: skips a session whose sets were all skipped", () => {
    const { last } = liftLookups([set({ at: "2026-10-01T10:00:00Z", workoutId: "w0", weight: 110, rpe: 8 }), set({ weight: 120, skipped: true })]);
    expect(last("squat")).toEqual({ weight: 110, reps: 5, rir: 2 });
  });
  it("e1rm: the best from the last 90 days", () => {
    const now = Date.parse("2026-11-12T00:00:00Z");
    const { e1rm } = liftLookups([set({ weight: 300, at: "2026-01-01T10:00:00Z" }), set({ weight: 100, reps: 5, rpe: 10 })], now);
    expect(e1rm("squat")).toBeCloseTo(100 * (1 + 5 / 30));
    expect(e1rm("row")).toBeUndefined();
  });
});

describe("blockWeeksRange", () => {
  it("fixes passed blocks, keeps the current one above its week, and frees the rest", () => {
    const c = cycle();
    const here = cyclePosition(plan({ blocks: c }), weeks(5), day(5));
    expect(here).toMatchObject({ blockIndex: 2, week: 0 });
    expect(blockWeeksRange(here, 0, c[0]!)).toEqual({ min: 4, max: 4 });
    expect(blockWeeksRange(here, 2, c[2]!)).toEqual({ min: 1, max: 8 });
    expect(blockWeeksRange(here, 3, c[3]!)).toEqual({ min: 1, max: 8 });
    const later = cyclePosition(plan({ blocks: c }), weeks(6), day(6));
    expect(blockWeeksRange(later, 2, c[2]!)).toEqual({ min: 2, max: 8 });
    expect(blockWeeksRange(null, 0, c[0]!)).toEqual({ min: 1, max: 8 });
  });
});

describe("parseBlocks", () => {
  it("keeps valid blocks and drops malformed ones entirely", () => {
    const ok = [{ id: "a", kind: "deload", weeks: 1 }];
    expect(parseBlocks(ok)).toEqual(ok);
    expect(parseBlocks([{ id: "a", kind: "nope", weeks: 1 }])).toEqual([]);
    expect(parseBlocks([{ id: "a", kind: "deload", weeks: 9 }])).toEqual([]);
    expect(parseBlocks([ok[0], ok[0]])).toEqual([]);
    expect(parseBlocks("x")).toEqual([]);
  });
});

describe("prescribe", () => {
  it("leaves week 1 of accumulation as the template", () => {
    expect(prescribe(squat, "accumulation", 0)).toEqual(squat);
    expect(prescribedSession(plan(), squat, [], { now: day(0) })).toEqual(squat);
  });
  it("returns the template when the plan has no blocks", () => {
    expect(prescribedSession(plan({ blocks: undefined }), squat, weeks(30))).toBe(squat);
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
    for (const kind of ["intensification", "realization"] as const) {
      const sets = prescribe(mixed, kind, 0).exercises[0]!.sets;
      expect(sets.filter((s) => s.kind).map((s) => s.kind)).toEqual(["warmup", "drop", "failure", "cooldown"]);
      expect(sets[0]!.kind).toBe("warmup");
      expect(sets[sets.length - 1]!.kind).toBe("cooldown");
    }
  });
  it("keeps session id, name and exercise order, and uses the round function", () => {
    const t = prescribe(squat, "deload", 0, { round: (_id, kg) => Math.round(kg) });
    expect([t.id, t.name, t.exercises.map((e) => e.exerciseId)]).toEqual(["s1", "Lower", ["squat", "leg_curl"]]);
    expect(normals(t)[0]!.weight).toBe(108);
  });
  it("prescribes from the position: deload week of the cycle", () => {
    expect(normals(prescribedSession(plan(), squat, weeks(4), { now: day(4) }))).toHaveLength(2);
  });
});

describe("plateRound", () => {
  it("snaps barbell lifts to the plates and other lifts to 2.5 kg", () => {
    const round = plateRound(20, [{ kg: 20, count: 20 }, { kg: 5, count: 20 }]);
    expect(round("squat", 97)).toBe(90);
    expect(round("leg_curl", 41.4)).toBe(42.5);
  });
});

describe("prescribe without template weights", () => {
  const blank: PlanSession = { id: "b", name: "b", exercises: [{ exerciseId: "squat", sets: [{ reps: 5 }, { reps: 5 }, { reps: 5 }, { reps: 5 }] }] };
  const last = (id: string) => (id === "squat" ? { weight: 120, reps: 5, rir: 2 } : undefined);
  it("takes the load from the last top set when the week changes reps or RIR", () => {
    // e1RM 120 * (1 + 7/30) = 148; 3 reps at RIR 2 is 148 / 1.1667 = 126.9
    expect(normals(prescribe(blank, "intensification", 0, { last }))[0]).toEqual({ reps: 3, rir: 2, weight: 127.5 });
    expect(normals(prescribe(blank, "accumulation", 2, { last }))[0]!.weight).toBe(122.5);
  });
  it("deload: the last weight less 10%", () => {
    expect(normals(prescribe(blank, "deload", 0, { last }))[0]!.weight).toBe(107.5);
  });
  it("deload after heavy doubles: the template reps' load from that e1RM, less 10%", () => {
    // e1RM 140 * (1 + 3/30) = 154; 5 reps at RIR 2 is 154 / 1.2333 = 124.9; less 10% = 112.4
    const doubles = () => ({ weight: 140, reps: 2, rir: 1 });
    expect(normals(prescribe(blank, "deload", 0, { last: doubles }))[0]!.weight).toBe(112.5);
  });
  it("stays blank without a last set, and in week one of accumulation", () => {
    expect(normals(prescribe(blank, "intensification", 0))[0]!.weight).toBeUndefined();
    expect(normals(prescribe(blank, "deload", 0, { last: () => undefined }))[0]!.weight).toBeUndefined();
    expect(prescribe(blank, "accumulation", 0, { last })).toEqual(blank);
    expect(normals(prescribe(blank, "accumulation", 1, { last }))[0]!.weight).toBeUndefined();
  });
});

describe("prescribe test week", () => {
  it("builds the max day on the better of the template and the lifter's e1RM", () => {
    // template e1RM 148; recent 160: 145.6, 156.8, 163.2
    const ladder = normals(prescribe(squat, "test", 0, { e1rm: () => 160 }));
    expect(ladder.map((x) => x.weight)).toEqual([145, 157.5, 162.5]);
    expect(normals(prescribe(squat, "test", 0, { e1rm: () => 100 }))[2]!.weight).toBe(150);
  });
  it("uses the lifter's e1RM for a blank template and picks that lift", () => {
    const blank: PlanSession = { id: "b", name: "b", exercises: [{ exerciseId: "pullup", sets: [{ reps: 8 }] }, { exerciseId: "squat", sets: [{ reps: 5 }] }] };
    const t = prescribe(blank, "test", 0, { e1rm: (id) => (id === "squat" ? 150 : undefined) });
    expect(t.exercises[1]!.sets.map((x) => x.reps)).toEqual([1, 1, 1]);
    expect(t.exercises[1]!.sets[2]!.weight).toBe(152.5);
    expect(t.exercises[0]!.sets).toHaveLength(1);
  });
  it("makes the PR attempt heavier than the e1RM even when rounding down would not", () => {
    // 100 kg e1RM: 102% is 102, which plates (2.5 kg steps) round down to 100.
    const lift: PlanSession = { id: "t", name: "t", exercises: [{ exerciseId: "squat", sets: [{ reps: 1, weight: 100, rir: 0 }] }] };
    const down = plateRound(20, [{ kg: 20, count: 20 }, { kg: 5, count: 20 }, { kg: 2.5, count: 20 }]);
    const t = normals(prescribe(lift, "test", 0, { round: down }));
    expect(t[2]!.weight).toBe(105);
    expect(t[0]!.weight).toBe(90);
  });
});

describe("deload and test weeks", () => {
  const extras: PlanSession = {
    id: "x",
    name: "x",
    exercises: [{ exerciseId: "squat", sets: [{ reps: 8, kind: "warmup" }, { reps: 5, weight: 100 }, { reps: 5, weight: 100 }, { reps: 12, kind: "drop" }, { reps: 15, kind: "failure" }, { reps: 10, kind: "cooldown" }] }],
  };
  it("drop failure and drop sets, keeping warm-up and cool-down", () => {
    for (const kind of ["deload", "test"] as const) {
      expect(prescribe(extras, kind, 0).exercises[0]!.sets.map((x) => x.kind ?? "normal").filter((k) => k !== "normal")).toEqual(["warmup", "cooldown"]);
    }
    expect(prescribe(extras, "intensification", 0).exercises[0]!.sets.map((x) => x.kind).filter(Boolean)).toEqual(["warmup", "drop", "failure", "cooldown"]);
  });
});
