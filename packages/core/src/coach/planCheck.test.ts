import { describe, expect, it } from "vitest";
import type { PlanSession } from "../plan";
import { checkPlan, newFaults, type CountedExercise, type PlanCheckInput } from "./planCheck";

const library: Record<string, [name: string, muscle: string, rest?: number]> = {
  bench: ["Bench press", "chest"], row: ["Barbell row", "lats"], ohp: ["Overhead press", "shoulders"], pullup: ["Weighted pull-up", "lats"], squat: ["Back squat", "quadriceps"], deadlift: ["Deadlift", "hamstrings"],
  lat_pulldown: ["Lat Pulldown", "lats"], dumbbell_flyes: ["Dumbbell Flyes", "chest"], triceps_pushdown: ["Triceps Pushdown", "triceps"], romanian_deadlift: ["Romanian Deadlift", "hamstrings"], leg_press: ["Leg Press", "quadriceps"],
  standing_calf_raises: ["Standing Calf Raises", "calves"], cable_crunch: ["Cable Crunch", "abdominals"], close_grip_bench_press: ["Close Grip Bench Press", "triceps"], side_lateral_raise: ["Side Lateral Raise", "shoulders"],
  face_pull: ["Face Pull", "shoulders"], lying_leg_curls: ["Lying Leg Curls", "hamstrings"], hammer_curls: ["Hammer Curls", "biceps"], hyperextension: ["Hyperextensions", "lower back"],
};
/** As in the library. Counting the squat's would put the hamstrings of the plan below inside the range. */
const helpers: Record<string, string[]> = { hyperextension: ["glutes", "hamstrings"], squat: ["calves", "glutes", "hamstrings", "lower back"], leg_press: ["calves", "glutes", "hamstrings"] };
const lookup = (id: string): CountedExercise | undefined => {
  const e = library[id];
  return e && { id, name: e[0], short: "", accent: "red", barbell: false, rest: 90, muscles: [e[1]], helpers: helpers[id] };
};
/** "bench 4x3 r180": 4 sets at 3 RIR with 180 s rest. */
const session = (name: string, ...exercises: string[]): PlanSession => ({
  id: name,
  name,
  exercises: exercises.map((x) => {
    const [, exerciseId, sets, rir, rest] = /^(\w+) (\d+)@(\d+) r(\d+)$/.exec(x)!;
    return { exerciseId: exerciseId!, rest: Number(rest), sets: Array.from({ length: Number(sets) }, () => ({ reps: 8, rir: Number(rir) })) };
  }),
});
const check = (sessions: PlanSession[], more: Partial<PlanCheckInput> = {}) => checkPlan({ sessions, trainingDays: sessions.map((_, i) => i + 1), goal: "hybrid", experience: "1to3", minutes: 60, mainLifts: [], lookup, ...more });
const texts = (faults: { text: string }[]) => faults.map((f) => f.text);

/** The plan the planner saved in the paid check of 2026-12-26 ("Bench focus, 4 days"). */
const benchFocus = [
  session("Upper A", "bench 4@3 r180", "row 4@2 r120", "ohp 3@2 r120", "lat_pulldown 3@2 r90", "dumbbell_flyes 2@2 r90", "triceps_pushdown 3@2 r75"),
  session("Lower A", "squat 4@3 r180", "romanian_deadlift 3@2 r120", "leg_press 3@2 r120", "standing_calf_raises 3@2 r75", "cable_crunch 3@2 r75"),
  session("Upper B", "bench 4@3 r180", "pullup 3@2 r120", "close_grip_bench_press 3@2 r120", "row 3@2 r120", "side_lateral_raise 3@2 r75", "face_pull 2@2 r75"),
  session("Lower B", "deadlift 3@3 r180", "squat 3@3 r120", "lying_leg_curls 3@2 r90", "lat_pulldown 3@2 r90", "standing_calf_raises 3@2 r75", "hammer_curls 3@2 r75", "cable_crunch 3@2 r75"),
];

describe("checkPlan", () => {
  // Bug: this plan went out with hamstrings under and the back over the guide's range, and nobody said so.
  it("finds what was off in the plan of the paid check, and nothing else", () => {
    const { faults, counted } = check(benchFocus);
    expect(texts(faults)).toEqual([
      "back: 17.5 sets a week, the guide wants 10 to 16",
      "hamstrings: 9 sets a week, the guide wants 10 to 16",
      "Bench press as a main lift: 9.5 sets a week with its variants at half, the guide wants 4 to 8",
    ]);
    expect(counted).toContain("chest 11.5");
    expect(counted).toContain("Pulling 16, pressing 16. Minutes: Upper A 59, Lower A 51, Upper B 57, Lower B 58.");
  });

  // Bugs: one long session, a lift trained once, too much pressing or a crowded muscle passes because only weekly sets are looked at.
  it("looks at each session, the days of a main lift and the balance too", () => {
    const { faults } = check([session("Push", "bench 6@2 r180", "dumbbell_flyes 6@1 r120", "ohp 4@2 r120"), session("Pull", "row 5@2 r120")], { minutes: 45, mainLifts: ["bench"] });
    expect(texts(faults)).toEqual(expect.arrayContaining([
      "Push: chest 12 sets in one session, the guide wants at most 11",
      "Push: 58 minutes, the lifter wants at most 45",
      "Bench press as a main lift: on 1 days a week, the guide wants at least 2",
      "pulling 5 sets a week, less than pressing with 16",
    ]));
  });

  // Bug: deload and warm-up sets counted as hard ones, or two sessions on three days counted as two a week.
  it("counts hard sets only, as often as a session comes round", () => {
    const [a, b] = [session("A", "bench 4@2 r120", "row 3@6 r120"), session("B", "bench 4@2 r120")];
    a.exercises[0]!.sets.unshift({ reps: 5, kind: "warmup" });
    expect(check([a, b], { trainingDays: [1, 3, 5] }).counted).toContain("chest 12, back 0,");
  });

  // Bug: an exercise the guide's table does not have counts for nothing, or one without muscles is left out in silence.
  it("takes helpers from the library only where the guide has no row", () => {
    expect(check([session("A", "hyperextension 4@2 r90")]).counted).toMatch(/hamstrings 2, glutes 2,/);
    expect(check([session("A", "row 2@2 r90", "no_such 2@2 r90")]).counted).toContain("Not counted, no muscles known: no_such.");
  });
});

// Bug: a small change is held up by faults the plan had all along, or one that makes an old fault worse goes through.
it("newFaults names what a change made worse, not what was off before", () => {
  const swap = (from: string, to?: string) => benchFocus.map((s) => ({ ...s, exercises: s.exercises.flatMap((e) => (e.exerciseId !== from ? [e] : to ? [{ ...e, exerciseId: to }] : [])) }));
  expect(newFaults(check(benchFocus), check(swap("hammer_curls")))).toEqual([]);
  expect(texts(newFaults(check(benchFocus), check(swap("lying_leg_curls"))))).toEqual(["hamstrings: 6 sets a week, the guide wants 10 to 16"]);
  expect(texts(newFaults(check(benchFocus), check(swap("row", "bench")))).some((t) => t.startsWith("pulling 9 sets a week"))).toBe(true);
});
