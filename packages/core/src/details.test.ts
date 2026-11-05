import { describe, expect, it } from "vitest";
import { addDays, addPlate, liftIcon, loadOf, MAX_PLATES_PER_SIDE, monthGrid, prEntry, shiftMonth, topBarbell, STANDARD_PLATES, type LoggedSet, type PrEntryInput } from "./index";

const NOW = new Date(2026, 10, 5, 18, 30);
const base: PrEntryInput = { exerciseId: "squat", weight: 140, reps: 1, scale: "rpe", day: "2026-11-05" };

describe("prEntry details", () => {
  it("takes the weight from the bar and plates when plates are given", () => {
    const r = prEntry({ ...base, weight: 999, plates: [20, 25, 15], bar: 20 }, NOW);
    expect(r.ok && [r.set.weight, r.set.plates]).toEqual([140, [25, 20, 15]]);
  });

  it("ignores plates on a lift without a barbell", () => {
    const r = prEntry({ ...base, exerciseId: "pullup", weight: 20, plates: [10] }, NOW);
    expect(r.ok && [r.set.weight, r.set.plates]).toEqual([20, undefined]);
  });

  it("keeps bodyweight and a trimmed video link", () => {
    const r = prEntry({ ...base, bodyweight: 82.5, videoUrl: "  https://youtu.be/abc  " }, NOW);
    expect(r.ok && [r.set.bodyweight, r.set.videoUrl]).toEqual([82.5, "https://youtu.be/abc"]);
    const blank = prEntry({ ...base, videoUrl: " " }, NOW);
    expect(blank.ok && blank.set.videoUrl).toBeUndefined();
  });

  it("rejects a bad bodyweight or link", () => {
    expect(prEntry({ ...base, bodyweight: 5 }, NOW).ok).toBe(false);
    expect(prEntry({ ...base, videoUrl: "youtube.com/x" }, NOW).ok).toBe(false);
    expect(prEntry({ ...base, videoUrl: "javascript:alert(1)" }, NOW).ok).toBe(false);
  });
});

describe("plates", () => {
  it("adds plates heaviest first and totals the bar", () => {
    expect(addPlate([20, 5], 10)).toEqual([20, 10, 5]);
    expect(loadOf([25, 20, 1.25], 20)).toBe(112.5);
    expect(loadOf([], 15)).toBe(15);
  });

  it("stops adding when the sleeve is full, and the entry rejects more", () => {
    const full = Array<number>(MAX_PLATES_PER_SIDE).fill(20);
    expect(addPlate(full, 5)).toEqual(full);
    expect(prEntry({ ...base, plates: [...full, 5], bar: 20 }, NOW)).toEqual({ ok: false, error: `At most ${MAX_PLATES_PER_SIDE} plates per side.` });
  });
});

describe("topBarbell", () => {
  const s = (weight: number, at: string, extra: Partial<LoggedSet> = {}): LoggedSet => ({ exerciseId: "squat", weight, reps: 1, at, ...extra });

  it("shows entered plates for the heaviest set", () => {
    const v = topBarbell([s(100, "a"), s(140, "b", { plates: [25, 20, 15] })], 20, STANDARD_PLATES);
    expect(v?.perSide).toEqual([25, 20, 15]);
    expect(v?.exact).toBe(true);
  });

  it("works plates out, or the closest below when the weight can't be loaded", () => {
    expect(topBarbell([s(100, "a")], 20, STANDARD_PLATES)?.perSide).toEqual([25, 15]);
    const off = topBarbell([s(101, "a")], 20, STANDARD_PLATES);
    expect([off?.exact, off?.perSide]).toEqual([false, [25, 15]]);
  });

  it("skips warm-ups and returns null with no sets", () => {
    expect(topBarbell([s(200, "a", { kind: "warmup" })], 20, STANDARD_PLATES)).toBeNull();
  });
});

describe("calendar", () => {
  it("lays November 2026 out from Monday", () => {
    const weeks = monthGrid({ year: 2026, month: 10 });
    expect(weeks[0]).toEqual([null, null, null, null, null, null, "2026-11-01"]);
    expect(weeks.at(-1)).toEqual(["2026-11-30", null, null, null, null, null, null]);
  });

  it("moves months and days across year ends", () => {
    expect(shiftMonth({ year: 2026, month: 0 }, -1)).toEqual({ year: 2025, month: 11 });
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
  });
});


describe("liftIcon", () => {
  it("draws the bar as a plate and falls back to a lone plate", () => {
    expect(liftIcon("squat").plate?.r).toBeGreaterThan(liftIcon("squat").head!.r);
    expect(liftIcon("unknown")).toMatchObject({ d: "", head: null, plate: { cx: 12, cy: 12 } });
  });
});
