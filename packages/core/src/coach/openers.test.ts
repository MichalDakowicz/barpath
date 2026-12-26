import { describe, expect, it } from "vitest";
import type { Plan } from "../plan";
import type { LoggedSet } from "../pr";
import type { CoachChange } from "./client";
import { chatOpeners, suggestedReplies } from "./openers";

/** A Saturday. */
const NOW = new Date(2026, 11, 26, 18, 0);
const set = (exerciseId: string, weight: number, reps: number, daysAgo: number): LoggedSet => ({ exerciseId, weight, reps, at: new Date(NOW.getTime() - daysAgo * 864e5).toISOString() });
const plan = (trainingDays: number[]): Plan => ({ id: "p", name: "P", trainingDays, active: true, updatedAt: "", sessions: [{ id: "s", name: "A", exercises: [] }] });
/** Bench held at 100 kg for the last weeks, with the record two months back. */
const flatBench = [set("bench", 105, 5, 60), ...[25, 18, 11, 4].map((d) => set("bench", 100, 5, d))];

describe("openers of an empty chat", () => {
  // Bug: a new lifter without a plan or a set is asked about today's session and a lift they never did.
  it("offers a plan first to a lifter who has nothing yet", () => {
    const openers = chatOpeners({ plan: undefined, sets: [] }, NOW);
    expect(openers[0]).toBe("Build me a plan");
    expect(openers.length).toBeGreaterThanOrEqual(3);
    expect(openers.join()).not.toMatch(/bar today|stuck/);
  });

  // Bug: "What's on the bar today?" on a rest day, or after the session is done.
  it("asks about today's session only on a training day that is still open", () => {
    const asks = (p: Plan, sets: LoggedSet[]) => chatOpeners({ plan: p, sets }, NOW).find((x) => /today/i.test(x));
    expect(asks(plan([6]), [])).toBe("What's on the bar today?");
    expect(asks(plan([1, 3]), [])).toBeUndefined();
    expect(asks(plan([6]), [set("bench", 100, 5, 0.1)])).toBe("How did today go?");
  });

  // Bug: a lift that is simply not trained any more, or one with a fresh record, is called stuck.
  it("names a lift that is trained but has not moved for four weeks", () => {
    const stuck = (sets: LoggedSet[]) => chatOpeners({ plan: plan([6]), sets }, NOW).find((x) => /stuck/.test(x));
    expect(stuck(flatBench)).toMatch(/bench is stuck/);
    expect(stuck(flatBench.slice(0, 2))).toBeUndefined();
    expect(stuck([...flatBench, set("bench", 107.5, 5, 2)])).toBeUndefined();
  });

  it("brings up the latest record of the week", () => {
    const sets = [set("squat", 140, 5, 20), set("squat", 152.5, 5, 2), set("bench", 90, 5, 30), set("bench", 95, 5, 5)];
    expect(chatOpeners({ plan: plan([1]), sets }, NOW)).toContain("I just hit 152.5 kg × 5 on squat. What's next?");
  });
});

describe("suggested replies", () => {
  const change = (over: Partial<CoachChange>): CoachChange => ({ id: "c", kind: "plan", status: "proposed", summary: "s", planId: null, before: null, after: {}, at: NOW.toISOString(), updatedAt: NOW.toISOString(), ...over });
  // Bug: "What do I start with?" under a plan accepted a month ago, or plan questions after a profile change.
  it("come only with a plan of today", () => {
    expect(suggestedReplies(change({}), NOW).length).toBeGreaterThan(0);
    expect(suggestedReplies(change({ status: "applied" }), NOW)).not.toEqual(suggestedReplies(change({}), NOW));
    expect(suggestedReplies(change({ status: "applied", updatedAt: "2026-11-26T10:00:00.000Z" }), NOW)).toEqual([]);
    expect(suggestedReplies(change({ kind: "profile", status: "applied" }), NOW)).toEqual([]);
    expect(suggestedReplies(undefined, NOW)).toEqual([]);
  });
});
