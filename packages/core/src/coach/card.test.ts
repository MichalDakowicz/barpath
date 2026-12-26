import { describe, expect, it } from "vitest";
import { exerciseById, setLibrary } from "../exercises";
import { changeGroups, changeLabel, changeName, changeState, planCard } from "./card";
import type { NewPlanDraft } from "./change";
import type { CoachChange } from "./client";
import { checkPlan } from "./planCheck";

const sets = (n: number, reps = 5, weight?: number) => Array.from({ length: n }, () => ({ reps, ...(weight && { weight }) }));
const session = (id: string, n: number) => ({ id, name: `Session ${id}`, exercises: [{ exerciseId: "bench", rest: 180, sets: sets(n, 5, 100) }] });
const change = (over: Partial<CoachChange>): CoachChange => ({ id: "c", kind: "plan", status: "applied", summary: "Lighter week", planId: "p", before: [], after: [], at: "", updatedAt: "", ...over });

describe("a change's card", () => {
  // Bug: a change to a plan that was deleted since (its plan id is gone) folds as a new plan without a name.
  it("folds to what it was: a plan by its name, the rest by the summary without its tags", () => {
    const fold = (over: Partial<CoachChange>) => [changeLabel(change(over)), changeName(change(over)), changeState(change(over))];
    const draft = { name: "Bench builder", trainingDays: [1], sessions: [session("a", 3)], blocks: [] };
    expect(fold({ planId: null, after: draft })).toEqual(["New plan", "Bench builder", "Accepted"]);
    expect(fold({ planId: null, after: { broken: true }, summary: "New plan: X" })).toEqual(["New plan", "New plan: X", "Accepted"]);
    expect(fold({ planId: null })).toEqual(["Plan change", "Lighter week", "Accepted"]);
    expect(fold({ summary: "Sets a week, bench up 1 (week 2026-12-21)", status: "rejected" })).toEqual(["Weekly sets", "Sets a week, bench up 1", "Turned down"]);
    expect(fold({ summary: "Deload week, half the sets (week 2026-12-21)" })[0]).toBe("Deload week");
    expect(fold({ kind: "profile", summary: "Profile: goal to strength" })).toEqual(["Profile change", "Goal to strength", "Saved"]);
  });

  // Bug: a time that leaves out the rests or the warm-up promises an hour's session in half the time.
  it("counts a session's time with warm-up and rests, and a plan's by its longest session", () => {
    // 9 min of warm-up + 10 sets of 40 s with 3 min rest = 45.7 min.
    const draft: NewPlanDraft = { name: "P", trainingDays: [1, 4], sessions: [session("a", 3), session("b", 10)], blocks: [] };
    expect(planCard(draft).schedule).toBe("Mon, Thu, up to 45 min a session");
    expect(planCard({ ...draft, trainingDays: [] }).schedule).toBe("2 sessions, any day, up to 45 min a session");
  });

  // Bug: the card says 85 minutes for a session the planner counted at 53, because its warm-up sets are counted on top of the warm-up.
  it("gives a session with warm-up sets the planner's minutes", () => {
    const warm = Array.from({ length: 6 }, () => ({ reps: 5, kind: "warmup" as const }));
    const sessions = [{ id: "a", name: "A", exercises: [{ exerciseId: "bench", rest: 180, sets: [...warm, ...sets(12)] }] }];
    const { counted } = checkPlan({ sessions, trainingDays: [1], goal: "strength", experience: null, minutes: null, mainLifts: [], lookup: exerciseById });
    expect(counted).toContain("Minutes: A 53.");
    expect(planCard({ name: "P", trainingDays: [1], sessions, blocks: [] }).schedule).toBe("Mon, up to 55 min a session");
  });

  // Bug: a lift without a weight looks like a mistake in the plan, or push-ups are said to need one.
  it("says where the weight comes from on the days that leave one out", () => {
    setLibrary([{ id: "Pushups", name: "Pushups", short: "push-ups", accent: "red", rest: 60, barbell: false, equipment: "body only" }]);
    const day = (id: string, exerciseId: string, weight?: number) => ({ id, name: id, exercises: [{ exerciseId, sets: sets(3, 5, weight) }] });
    const { days } = planCard({ name: "P", trainingDays: [], sessions: [day("a", "bench", 100), day("b", "bench"), day("c", "Pushups")], blocks: [] });
    setLibrary([]);
    expect(days.map((d) => d.weightNote !== null)).toEqual([false, true, false]);
  });

  // Bug: two changed sessions run into one list and can't be told apart.
  it("groups what changes by session and shows only the part that differs", () => {
    const groups = changeGroups(change({ before: [session("a", 3), session("b", 3)], after: [session("a", 4), { ...session("b", 3), exercises: [{ exerciseId: "bench", rest: 120, sets: sets(3, 5, 100) }] }] }));
    expect(groups.map((g) => [g.session, ...g.lines.map((l) => `${l.was} > ${l.now}`)])).toEqual([
      ["Session a", "3×5 > 4×5 @ 100 kg"],
      ["Session b", "3×5 @ 100 kg, rest 3:00 > 3×5 @ 100 kg, rest 2:00"],
    ]);
  });
});
