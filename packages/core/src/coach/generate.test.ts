import { describe, expect, it } from "vitest";
import { newGym } from "../gym";
import { exerciseIdsIn, parseSessions } from "./change";
import { generatePlan, toPlan, type GenerateInput, type GeneratedPlan } from "./generate";

let n = 0;
const base = (over: Partial<GenerateInput> = {}): GenerateInput => ({
  goal: "hybrid",
  daysPerWeek: 4,
  gym: null,
  e1rms: { squat: 175, bench: 130, deadlift: 210 },
  avoid: new Set(),
  newId: () => `s${++n}`,
  ...over,
});
const ok = (r: GeneratedPlan | { error: string }): GeneratedPlan => {
  if ("error" in r) throw new Error(r.error);
  return r;
};

describe("generatePlan", () => {
  it("builds the right number of sessions and weekdays for 2 to 6 days", () => {
    for (const d of [2, 3, 4, 5, 6]) {
      const p = ok(generatePlan(base({ daysPerWeek: d })));
      expect(p.sessions).toHaveLength(d);
      expect(p.trainingDays).toHaveLength(d);
      expect(new Set(p.sessions.map((s) => s.id)).size).toBe(d);
    }
    expect("error" in generatePlan(base({ daysPerWeek: 7 }))).toBe(true);
    expect("error" in generatePlan(base({ daysPerWeek: 3.5 }))).toBe(true);
  });

  it("output passes the same validation the coach's proposals do", () => {
    const p = ok(generatePlan(base()));
    expect("sessions" in parseSessions(p.sessions)).toBe(true);
  });

  it("loads the main lift from the e1RM, rounded to plates, and leaves other lifts blank", () => {
    const p = ok(generatePlan(base({ goal: "strength", daysPerWeek: 4 })));
    const lowerA = p.sessions[1]!;
    const squat = lowerA.exercises.find((e) => e.exerciseId === "squat")!;
    expect(squat.sets).toHaveLength(4);
    expect(squat.sets[0]).toMatchObject({ reps: 4, rir: 2 });
    // 175 / (1 + 6/30) = 145.8, rounded down to what the plates build.
    expect(squat.sets[0]!.weight).toBe(145);
    const calves = lowerA.exercises.find((e) => e.exerciseId === "standing_calf_raises")!;
    expect(calves.sets[0]!.weight).toBeUndefined();
  });

  it("never programs an avoided exercise and uses the next choice instead", () => {
    const p = ok(generatePlan(base({ avoid: new Set(["bench"]) })));
    const ids = exerciseIdsIn(p.sessions);
    expect(ids).not.toContain("bench");
    expect(ids).toContain("dumbbell_bench_press");
  });

  it("prefers a liked exercise when a slot has several", () => {
    const p = ok(generatePlan(base({ liked: new Set(["incline_dumbbell_press"]), daysPerWeek: 5 })));
    expect(exerciseIdsIn(p.sessions)).toContain("incline_dumbbell_press");
  });

  it("stays inside a bodyweight-only gym and says what is missing", () => {
    const gym = newGym("calisthenics", "g", "now");
    const p = ok(generatePlan(base({ gym, e1rms: {} })));
    const ids = exerciseIdsIn(p.sessions);
    expect(ids).not.toContain("squat");
    expect(ids).not.toContain("bench");
    expect(ids).toContain("pushups");
    expect(p.notes.join(" ")).toMatch(/nothing for/);
  });

  it("never repeats an exercise inside one session", () => {
    for (const s of ok(generatePlan(base({ daysPerWeek: 6 }))).sessions) {
      const ids = s.exercises.map((e) => e.exerciseId);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("notes lifts without an e1RM and names the plan by goal", () => {
    const p = ok(generatePlan(base({ e1rms: {}, goal: "hypertrophy", daysPerWeek: 3 })));
    expect(p.name).toBe("Size 3 days");
    expect(p.notes.join(" ")).toMatch(/No e1RM yet/);
    expect(toPlan(p, "id", "t")).toMatchObject({ id: "id", active: false, name: "Size 3 days" });
  });
});

describe("generatePlan strength cycle", () => {
  it("gives strength and hybrid plans the 11-week cycle and size plans none", () => {
    for (const goal of ["strength", "hybrid"] as const) {
      const p = ok(generatePlan(base({ goal })));
      expect(p.blocks.map((b) => [b.kind, b.weeks])).toEqual([["accumulation", 4], ["deload", 1], ["intensification", 3], ["realization", 1], ["test", 1], ["deload", 1]]);
      expect(new Set(p.blocks.map((b) => b.id)).size).toBe(6);
      expect(p.notes.join(" ")).toMatch(/strength cycle of 11 weeks \(accumulation 4, deload 1, intensification 3, realization 1, test 1, deload 1\)/);
      expect(toPlan(p, "id", "t")).toMatchObject({ blocks: p.blocks, cycleStart: "t" });
    }
    const size = ok(generatePlan(base({ goal: "hypertrophy" })));
    expect(size.blocks).toEqual([]);
    expect(size.notes.join(" ")).not.toMatch(/cycle/);
    expect(toPlan(size, "id", "t")).not.toHaveProperty("blocks");
  });
});
