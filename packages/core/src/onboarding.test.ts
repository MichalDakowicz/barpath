import { describe, expect, it } from "vitest";
import { ageToBirthYear, birthYearToAge, profileAnswers, calibrationLifts, MAX_LIFTS, maxE1rm, maxPrEntry, onboardingGenerateInput, onboardingProfilePatch, ONBOARDING_STEPS, POPULAR_EXERCISES, stepProgress } from "./onboarding";
import { exerciseById } from "./exercises";
import { prEntry } from "./prEntry";
import { generatePlan } from "./coach/generate";
import { PROFILE_DEFAULTS } from "./profile";

const now = new Date(2026, 10, 12, 10);

describe("steps", () => {
  it("numbers the steps from 1", () => {
    expect(ONBOARDING_STEPS).toHaveLength(9);
    expect(stepProgress("goal")).toEqual({ index: 1, total: 9 });
    expect(stepProgress("plan")).toEqual({ index: 9, total: 9 });
  });

  it("asks about a watch after preferences and before the key", () => {
    expect(ONBOARDING_STEPS.slice(5, 8)).toEqual(["prefs", "watch", "key"]);
  });

  it("asks max lifts that are starter exercises", () => {
    for (const e of MAX_LIFTS) expect(exerciseById(e.id), e.id).toBeDefined();
  });
});

describe("maxE1rm", () => {
  it("reads a 1RM, a weight x reps and rejects the rest", () => {
    expect(maxE1rm({ kind: "1rm", weight: 140 })).toBe(140);
    expect(maxE1rm({ kind: "reps", weight: 100, reps: 5 })).toBeCloseTo(116.67, 1);
    expect(maxE1rm({ kind: "reps", weight: 100, reps: 5, rpe: 8 })).toBeCloseTo(123.33, 1);
    expect(maxE1rm({ kind: "unknown" })).toBeUndefined();
    expect(maxE1rm({ kind: "1rm", weight: 0 })).toBeUndefined();
    expect(maxE1rm({ kind: "reps", weight: 100, reps: 13 })).toBeUndefined();
    expect(maxE1rm({ kind: "reps", weight: 100, reps: 0 })).toBeUndefined();
    expect(maxE1rm({ kind: "reps", weight: 100, reps: 5, rpe: 4 })).toBeUndefined();
  });
});

describe("maxPrEntry", () => {
  it("builds input that prEntry accepts, dated today", () => {
    const input = maxPrEntry("squat", { kind: "reps", weight: 100, reps: 5, rpe: 8 }, "rpe", 80, now)!;
    expect(input).toMatchObject({ exerciseId: "squat", weight: 100, reps: 5, effort: 8, day: "2026-11-12", bodyweight: 80 });
    const r = prEntry(input, now);
    expect(r.ok && r.set).toMatchObject({ weight: 100, reps: 5, rpe: 8, bodyweight: 80 });
  });

  it("makes a 1RM a single, converts RPE to RIR for rir users and skips unknown", () => {
    expect(maxPrEntry("bench", { kind: "1rm", weight: 100 }, "rpe", undefined, now)).toMatchObject({ reps: 1 });
    expect(maxPrEntry("bench", { kind: "reps", weight: 100, reps: 3, rpe: 8 }, "rir", undefined, now)).toMatchObject({ effort: 2 });
    expect(maxPrEntry("bench", { kind: "unknown" }, "rpe")).toBeNull();
  });
});

describe("age", () => {
  it("converts both ways within 13-100", () => {
    expect(ageToBirthYear(30, now)).toBe(1996);
    expect(birthYearToAge(1996, now)).toBe(30);
    expect(ageToBirthYear(12, now)).toBeNull();
    expect(ageToBirthYear(101, now)).toBeNull();
    expect(ageToBirthYear(20.5, now)).toBeNull();
    expect(birthYearToAge(2020, now)).toBeNull();
  });
});

describe("onboardingProfilePatch", () => {
  it("holds only what was answered", () => {
    expect(onboardingProfilePatch({}, now)).toEqual({});
    expect(onboardingProfilePatch({ goal: "strength", priority: ["squat"], bodyweight: 82, age: 30, days: 4, minutes: 60 }, now)).toEqual({
      goal: "strength",
      priority_lifts: ["squat"],
      bodyweight_kg: 82,
      birth_year: 1996,
      days_per_week: 4,
      session_minutes: 60,
    });
    expect(onboardingProfilePatch({ goal: "hybrid", priority: ["squat"] }, now)).toEqual({ goal: "hybrid" });
  });
});

describe("onboardingGenerateInput", () => {
  const lookups = { goal: "hybrid" as const, birthYear: null, gym: null, bestE1rms: { squat: 150, bench: 90 }, newId: () => "id" };

  it("defaults goal and days, merges the better e1RM and reads prefs", () => {
    const input = onboardingGenerateInput(
      { maxes: { squat: { kind: "1rm", weight: 140 }, bench: { kind: "1rm", weight: 100 }, deadlift: { kind: "unknown" } }, prefs: { row: "avoid", pullup: "like", ohp: "dislike" }, minutes: 45 },
      lookups,
    );
    expect(input).toMatchObject({ goal: "hybrid", daysPerWeek: 3, e1rms: { squat: 150, bench: 100 }, sessionMinutes: 45 });
    expect(input.e1rms.deadlift).toBeUndefined();
    expect([...input.avoid]).toEqual(["row"]);
    expect([...input.liked!]).toEqual(["pullup"]);
    expect("error" in generatePlan(input)).toBe(false);
  });

  it("passes priority lifts for strength only", () => {
    expect(onboardingGenerateInput({ goal: "strength", priority: ["bench"] }, lookups).priority).toEqual(["bench"]);
    expect(onboardingGenerateInput({ goal: "hypertrophy", priority: ["bench"] }, lookups).priority).toBeUndefined();
  });

  // Bugs: a 17-year-old's first plan has max attempts, also when they turn 18 later this year or skipped the
  // question on a second run; or an adult, or someone who never gave an age, loses the cycle.
  it("gives no strength cycle to someone who can be under 18", () => {
    const blocks = (age: number | undefined, birthYear: number | null = null) => {
      const p = generatePlan(onboardingGenerateInput({ goal: "strength", age }, { ...lookups, birthYear }, now));
      return "error" in p ? p.error : p.blocks.map((b) => b.kind);
    };
    const cycle = ["accumulation", "deload", "intensification", "realization", "test", "deload"];
    expect([blocks(17), blocks(18), blocks(undefined, 2009), blocks(undefined, 2008)]).toEqual([[], [], [], []]);
    expect([blocks(19), blocks(undefined, 2007), blocks(undefined), blocks(30, 2009)]).toEqual([cycle, cycle, cycle, cycle]);
  });
});

describe("calibrationLifts", () => {
  it("names main lifts with no e1RM and no weight", () => {
    const s = (w?: number) => ({ reps: 5, ...(w === undefined ? {} : { weight: w }) });
    const session = {
      id: "s",
      name: "A",
      exercises: [
        { exerciseId: "squat", sets: [s()] },
        { exerciseId: "bench", sets: [s(80)] },
        { exerciseId: "deadlift", sets: [s()] },
        { exerciseId: "plank", sets: [s()] },
      ],
    };
    expect(calibrationLifts(session, { deadlift: 200 })).toEqual(["squat"]);
  });

  it("skips bodyweight lifts, even with a weight-0 history", () => {
    const sets = [{ reps: 8 }];
    const session = { id: "s", name: "A", exercises: [{ exerciseId: "pullup", sets }, { exerciseId: "chin-up", sets }, { exerciseId: "pushups", sets }] };
    expect(calibrationLifts(session, { pullup: 0 })).toEqual([]);
  });
});

describe("profileAnswers", () => {
  it("starts a re-run from what the profile holds", () => {
    const p = { ...PROFILE_DEFAULTS, goal: "strength" as const, priority_lifts: ["squat"], experience: "3to5" as const, bodyweight_kg: 82, birth_year: 1996, days_per_week: 4, session_minutes: 90 as const };
    expect(profileAnswers(p, now)).toEqual({ goal: "strength", priority: ["squat"], experience: "3to5", bodyweight: 82, age: 30, days: 4, minutes: 90 });
  });

  it("leaves unanswered fields out", () => {
    expect(profileAnswers(PROFILE_DEFAULTS, now)).toEqual({ goal: "hybrid" });
  });
});
