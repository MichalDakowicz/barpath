import { describe, expect, it } from "vitest";
import { checkinDue, dedupeCheckins, checkinFromRow, checkinSummary, checkinToRow, parseCheckin, scoreFromLevel, sorenessToLevel, stepSleep, type Checkin, type Workout } from "./index";

const checkin = (extra: Partial<Checkin> = {}): Checkin => ({ id: "c1", day: "2026-11-13", soreness: {}, updatedAt: "t", ...extra });
const workout = (startedAt: Date): Workout => ({ id: "w", name: "x", startedAt: startedAt.toISOString(), exercises: [] });

describe("checkin rows", () => {
  it("round-trips, leaving unanswered columns out", () => {
    const row = { id: "c1", day: "2026-11-13", stress: 2, fatigue: null, soreness: { quads: 3, back: 2 }, sleep_h: "6.5", updated_at: "u" };
    const c = checkinFromRow(row);
    expect(c).toEqual({ id: "c1", day: "2026-11-13", stress: 2, soreness: { quads: 3, back: 2 }, sleepH: 6.5, updatedAt: "u" });
    expect(checkinToRow(c)).toEqual({ id: "c1", day: "2026-11-13", stress: 2, fatigue: null, soreness: { quads: 3, back: 2 }, sleep_h: 6.5 });
  });
  it("drops values outside 1 to 5, unknown muscles and impossible sleep", () => {
    const c = checkinFromRow({ id: "c1", day: "2026-11-13", stress: 7, fatigue: 0, soreness: { toes: 2, chest: 9, abs: 4 }, sleep_h: 20, updated_at: "u" });
    expect(c).toEqual({ id: "c1", day: "2026-11-13", soreness: { abs: 4 }, updatedAt: "u" });
  });
});

describe("parseCheckin", () => {
  it("cleans a valid check-in", () => expect(parseCheckin({ ...checkin({ stress: 3, soreness: { chest: 2 } }), extra: 1 })).toEqual(checkin({ stress: 3, soreness: { chest: 2 } })));
  it("rejects a missing id, a bad day, or nothing answered", () => {
    expect(parseCheckin({ ...checkin({ stress: 3 }), id: "" })).toBeNull();
    expect(parseCheckin({ ...checkin({ stress: 3 }), day: "13/11/2026" })).toBeNull();
    expect(parseCheckin({ ...checkin({ stress: 3 }), day: "2026-02-31" })).toBeNull();
    expect(parseCheckin({ ...checkin() })).toBeNull();
    expect(parseCheckin({ ...checkin(), stress: 6, soreness: { toes: 1 } })).toBeNull();
  });
});

describe("dedupeCheckins", () => {
  it("keeps one per day, the latest updated, and one per id", () => {
    const a = checkin({ id: "a", stress: 1, updatedAt: "2026-11-13T07:00" });
    const b = checkin({ id: "b", stress: 2, updatedAt: "2026-11-13T08:00" });
    const c = checkin({ id: "c", day: "2026-11-12", updatedAt: "t" });
    expect(dedupeCheckins([a, c, b])).toEqual([c, b]);
    expect(dedupeCheckins([c, { ...c, day: "2026-11-11" }])).toEqual([c]);
  });
});

describe("sorenessToLevel", () => {
  it("maps 1 to 0, 2 to 3 to 1 and 4 to 5 to 2", () => expect(([1, 2, 3, 4, 5] as const).map(sorenessToLevel)).toEqual([0, 1, 1, 2, 2]));
});

describe("scoreFromLevel", () => {
  it("puts a feedback level back on the 1 to 5 scale, and round-trips through sorenessToLevel", () => {
    expect(([0, 1, 2] as const).map(scoreFromLevel)).toEqual([1, 2, 4]);
    expect(([0, 1, 2] as const).map((l) => sorenessToLevel(scoreFromLevel(l)))).toEqual([0, 1, 2]);
  });
});

describe("stepSleep", () => {
  it("starts at 7 h, steps by half hours and stays within 0 to 14", () => {
    expect(stepSleep(undefined, 1)).toBe(7);
    expect(stepSleep(undefined, -1)).toBe(7);
    expect(stepSleep(7, 1)).toBe(7.5);
    expect(stepSleep(0, -1)).toBe(0);
    expect(stepSleep(14, 1)).toBe(14);
  });
});

describe("checkinDue", () => {
  const now = new Date(2026, 10, 13, 8);
  it("is due in the morning with nothing yet", () => expect(checkinDue([], [], now, null)).toBe(true));
  it("is not due before 04:00", () => expect(checkinDue([], [], new Date(2026, 10, 13, 3, 59), null)).toBe(false));
  it("is not due once checked in today, but is after yesterday's", () => {
    expect(checkinDue([checkin()], [], now, null)).toBe(false);
    expect(checkinDue([checkin({ day: "2026-11-12" })], [], now, null)).toBe(true);
  });
  it("is not due after a workout started today, or when dismissed today", () => {
    expect(checkinDue([], [workout(new Date(2026, 10, 13, 7))], now, null)).toBe(false);
    expect(checkinDue([], [workout(new Date(2026, 10, 12, 18))], now, null)).toBe(true);
    expect(checkinDue([], [], now, "2026-11-13")).toBe(false);
    expect(checkinDue([], [], now, "2026-11-12")).toBe(true);
  });
});

describe("checkinSummary", () => {
  it("lists what was answered, muscles in the usual order", () => {
    expect(checkinSummary(checkin({ stress: 2, fatigue: 3, soreness: { quads: 3, back: 2 }, sleepH: 6.5 }))).toBe("Stress 2 · Fatigue 3 · Sore: back 2, quads 3 · Slept 6.5 h");
    expect(checkinSummary(checkin({ fatigue: 1 }))).toBe("Fatigue 1");
  });
});
