import { describe, expect, it } from "vitest";
import { nextSession, planDay, type Plan, type Workout } from "./index";

const plan: Plan = {
  id: "p1",
  name: "PPL",
  trainingDays: [1, 3, 5],
  active: true,
  updatedAt: "2026-11-01T00:00:00Z",
  sessions: ["push", "pull", "legs"].map((id) => ({ id, name: id, exercises: [] })),
};

const done = (sessionId: string, startedAt: string, ended = true): Workout => ({
  id: `${sessionId}-${startedAt}`,
  planId: "p1",
  sessionId,
  name: sessionId,
  startedAt,
  endedAt: ended ? startedAt : undefined,
  exercises: [],
});

// 2026-11-02 is a Monday.
const monday = new Date(2026, 10, 2, 9);
const tuesday = new Date(2026, 10, 3, 9);

describe("nextSession", () => {
  it("starts with the first session", () => {
    expect(nextSession(plan, [])?.id).toBe("push");
  });
  it("follows the last finished workout and loops", () => {
    expect(nextSession(plan, [done("push", "2026-10-26"), done("pull", "2026-10-28")])?.id).toBe("legs");
    expect(nextSession(plan, [done("legs", "2026-10-30")])?.id).toBe("push");
  });
  it("ignores unfinished workouts and other plans", () => {
    expect(nextSession(plan, [done("push", "2026-10-26", false), { ...done("push", "2026-10-27"), planId: "p2" }])?.id).toBe("push");
  });
  it("restarts when the last session was removed from the plan", () => {
    expect(nextSession(plan, [done("arms", "2026-10-30")])?.id).toBe("push");
  });
  it("is null for a plan without sessions", () => {
    expect(nextSession({ ...plan, sessions: [] }, [])).toBeNull();
  });
});

describe("planDay", () => {
  it("trains on a set training day", () => {
    expect(planDay(plan, [], monday)).toMatchObject({ training: true, daysUntil: 0 });
  });
  it("rests between training days and keeps the missed session", () => {
    const day = planDay(plan, [done("push", "2026-10-30")], tuesday);
    expect(day).toMatchObject({ training: false, daysUntil: 1 });
    expect(day?.session.id).toBe("pull");
  });
  it("wraps to next week", () => {
    expect(planDay({ ...plan, trainingDays: [1] }, [], tuesday)?.daysUntil).toBe(6);
  });
  it("trains every day without fixed days", () => {
    expect(planDay({ ...plan, trainingDays: [] }, [], tuesday)).toMatchObject({ training: true, daysUntil: 0 });
  });
});
