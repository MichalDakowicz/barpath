import { describe, expect, it } from "vitest";
import { exerciseById } from "../exercises";
import { landmarksFor } from "../landmarks";
import type { LoggedSet } from "../pr";
import { historyFacts, weekFacts, weekPlanned, weekSaid } from "./logFacts";

let id = 0;
const logged = (day: string, n: number, over: Partial<LoggedSet> = {}): LoggedSet[] =>
  Array.from({ length: n }, () => ({ id: `s${++id}`, exerciseId: "bench", weight: 85, reps: 5, rpe: 8, at: `${day}T10:00:00.000Z`, ...over }));
const facts = (sets: LoggedSet[], over = {}) => historyFacts(sets, { dayOf: (at) => at.slice(0, 10), scale: "rpe", cut: false, compare: true, ...over })[0]!;

describe("the log as the coach reads it", () => {
  // Bug: "it's getting easier" for two sessions at the same RPE; only a difference in the log may say so.
  it("says whether the same set got easier, or not", () => {
    const compared = (rpe: number) => facts([...logged("2026-12-21", 3), ...logged("2026-12-14", 3, { rpe })]).same_weight_and_reps;
    expect([8, 8.5, 7].map(compared)).toEqual([
      ["85 kg for 5: RPE 8 on 2026-12-21, RPE 8 on 2026-12-14, the same effort"],
      ["85 kg for 5: RPE 8 on 2026-12-21, RPE 8.5 on 2026-12-14, easier now"],
      ["85 kg for 5: RPE 8 on 2026-12-21, RPE 7 on 2026-12-14, harder now"],
    ]);
    expect(facts([...logged("2026-12-21", 3), ...logged("2026-12-14", 3, { reps: 6 })])).not.toHaveProperty("same_weight_and_reps");
  });

  // Bug: a day the row limit cut in half reads as "1 set of 5", and the coach asks why they stopped early.
  it("leaves out the day the limit cut in half", () => {
    const sets = [...logged("2026-12-21", 3), ...logged("2026-12-14", 1)];
    expect(facts(sets, { cut: true }).done).toEqual(["2026-12-21: 3 sets of 5 at 85 kg, RPE 8"]);
    expect(facts(logged("2026-12-21", 2), { cut: true }).done).toHaveLength(1);
  });

  // Bugs: "I haven't checked your back's target range", because the count came without it; the plan's 14 back sets are 17 in the next answer.
  it("puts the sets of a week beside the range and the plan's own count", () => {
    const row = { exerciseId: "row", weight: 70 };
    const input = { sets: logged("2026-12-24", 5, row), days: 7, experience: null, landmarks: [], now: new Date("2026-12-26T12:00:00Z"), lookup: exerciseById };
    const round = [{ day: null, at: null, session: { id: "a", name: "A", exercises: [{ exerciseId: "row", sets: [{ reps: 5, kind: "warmup" as const }, { reps: 8 }, { reps: 8 }] }] } }];
    const planned = weekPlanned(round, [1, 3, 5], exerciseById);
    const marks = landmarksFor(null, []);
    const beside = (trained: string[], next: string | null = "2026-12-28", days = 7) => weekFacts({ ...input, days }, { sets: planned, trained, next, today: "2026-12-26" }).groups[0]!;
    expect(beside(["2026-12-24", "2026-12-19"])).toEqual(
      { group: "back", covers: "lats, middle back, lower back", sets: 5, range_a_week: `${marks.back.mev} to ${marks.back.mrv}`, logged_is: "below the range", plan_a_week: 6 },
    );
    // Bug: "5 sets under what your plan calls for", for a plan that starts on Monday or had no full week yet.
    expect([beside([]), beside([], null), beside(["2026-12-24", "2026-12-20"]), beside(["2026-12-19"], null, 3)].map((g) => g.plan_a_week)).toEqual([
      "6 a week, starting 2026-12-28", "6 a week, not started yet", "6 a week, only since 2026-12-20", 6,
    ]);
    expect(weekSaid(planned, marks)).toContain(`back 6 (range ${marks.back.mev} to ${marks.back.mrv})`);
  });
});
