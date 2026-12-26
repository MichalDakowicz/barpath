import { describe, expect, it } from "vitest";
import { strengthCycle } from "../blocks";
import { exerciseById } from "../exercises";
import type { Plan, PlanSet, Workout } from "../plan";
import { STANDARD_PLATES } from "../plates";
import { barSaid, comingRound, nextOf, planFacts, type Loading } from "./planFacts";

const sets = (n: number, reps: number, weight?: number, rir = 3): PlanSet[] => Array.from({ length: n }, () => ({ reps, weight, rir }));
const plan = (over: Partial<Plan> = {}): Plan => ({
  id: "p", name: "Base", trainingDays: [2, 5], active: true, updatedAt: "t",
  sessions: [
    { id: "l1", name: "Lower 1: Deadlift", exercises: [{ exerciseId: "deadlift", sets: sets(3, 4, 150) }, { exerciseId: "squat", sets: sets(3, 6, 102.5) }] },
    { id: "l2", name: "Lower 2: Squat", exercises: [{ exerciseId: "squat", sets: [...sets(2, 4, 110), ...sets(1, 8, 90, 2)] }, { exerciseId: "row", sets: sets(3, 8) }] },
  ],
  ...over,
});
const done = (sessionId: string, day: string): Workout => ({ id: day, planId: "p", sessionId, name: sessionId, startedAt: `${day}T23:50:00.000Z`, endedAt: `${day}T23:59:00.000Z`, exercises: [] });
const loading: Loading = { bar: 20, plates: STANDARD_PLATES, lookup: exerciseById, last: () => ({ weight: 75, reps: 8 }), scale: "rpe" };
const coming = (workouts: Workout[], today: string, p = plan()) => comingRound(p, workouts, today, { round: (_id, w) => w });
const squat = (workouts: Workout[], today: string) => {
  const next = nextOf("squat", coming(workouts, today), loading)!;
  return `${next.day} ${next.session}, ${next.sets}`;
};

describe("the plan as the coach reads it", () => {
  // Bugs: "6 sets of 6" for 3 x 6, counted from a list of sets; a lift's heavy and light sets run together; plates worked out by the model.
  it("groups the sets of a lift and gives the plates of every weight", () => {
    expect(squat([], "2026-12-26")).toBe("2026-12-29 Lower 1: Deadlift, 3 sets of 6 at 102.5 kg, RPE 7 (3 in reserve); each side 25, 15 and 1.25 kg");
    expect(nextOf("squat", coming([done("l1", "2026-12-22")], "2026-12-26"), { ...loading, scale: "rir" })!.sets).toBe(
      "2 sets of 4 at 110 kg, RIR 3, then 1 set of 8 at 90 kg, RIR 2; 110 kg is each side 25 and 20 kg; 90 kg is each side 25 and 10 kg",
    );
  });

  // Bug: "your next squat is Lower 2 on Friday", taken from the session's name, though Tuesday's session has squats.
  it("finds the next day of a lift, past the one that was trained today, also just before midnight", () => {
    // Tuesday, before and after the session that ended a minute before midnight, and the minute after it.
    expect(squat([], "2026-12-29")).toContain("2026-12-29 Lower 1");
    expect(squat([done("l1", "2026-12-29")], "2026-12-29")).toContain("2027-01-01 Lower 2");
    expect(squat([done("l1", "2026-12-29")], "2026-12-30")).toContain("2027-01-01 Lower 2");
    expect(nextOf("bench", coming([], "2026-12-29"), loading)).toBeNull();
  });

  // Bug: a session two weeks from here gets the sets and loads of this week, or of a week the plan is not in then.
  it("asks for the sets of the week a session falls in", () => {
    const p = plan({ trainingDays: [1], blocks: strengthCycle(() => "b") });
    const week = (at: { cycleWeek: number } | null) => at?.cycleWeek;
    expect(coming([], "2026-12-28", p).map((c) => [c.day, week(c.at)])).toEqual([["2026-12-28", 0], ["2027-01-04", 1]]);
  });

  // Bug: "I don't have a gym set up, so I can't work out the plates", to a lifter whose profile has a bar and plates.
  it("counts the bar and plates of the profile as set up", () => {
    expect(barSaid(20, STANDARD_PLATES, false)).toBe("20 kg bar, plates of 25, 20, 15, 10, 5, 2.5 and 1.25 kg. These are set up; do not ask for a gym or plates");
    expect(barSaid(15, [{ kg: 20, count: 2 }, { kg: 5, count: 4 }, { kg: 2.5, count: 1 }], true)).toBe("15 kg bar, plates of 20 (1 a side) and 5 (2 a side) kg");
  });

  // Bug: a plan without fixed days has no "coming" at all, so the coach has no next session to name.
  it("orders the sessions of a plan without fixed days", () => {
    const facts = planFacts({ ...loading, plan: plan({ trainingDays: [] }), coming: coming([done("l1", "2026-12-22")], "2026-12-26", plan({ trainingDays: [] })), today: "2026-12-26", trainedToday: false, gymSaved: true, setsAWeek: "" });
    expect(facts.sessions.map((s) => `${s.session}, ${s.day}`)).toEqual(["Lower 2: Squat, no fixed day, up next", "Lower 1: Deadlift, no fixed day, 1 session later"]);
    expect(facts.sessions[0]!.exercises[1]).toBe("Barbell row: 3 sets of 8, RPE 7 (3 in reserve); no weight planned, last time 75 kg for 8");
  });
});
