import { describe, expect, it } from "vitest";
import { detectPrs, e1rm, loadFor, onAccent, plateMath, type LoggedSet } from "./index";

describe("e1rm", () => {
  it("uses Epley and returns the weight for a single", () => {
    expect(e1rm(100, 5)).toBeCloseTo(116.67, 2);
    expect(e1rm(140, 1)).toBe(140);
  });
  it("adds reps in reserve from RPE", () => {
    expect(e1rm(100, 5, 8)).toBeCloseTo(e1rm(100, 7), 6);
  });
  it("inverts with loadFor", () => {
    expect(loadFor(e1rm(100, 5), 5)).toBeCloseTo(100, 6);
  });
});

describe("plateMath", () => {
  it("builds 142.5 from standard plates", () => {
    expect(plateMath(142.5)).toEqual({ total: 142.5, perSide: [25, 25, 10, 1.25] });
  });
  it("rounds down when microplates are missing", () => {
    expect(plateMath(142.5, 20, [{ kg: 25, count: 4 }, { kg: 10, count: 2 }]).total).toBe(140);
  });
  it("returns the bar for light targets", () => {
    expect(plateMath(15)).toEqual({ total: 20, perSide: [] });
  });
});

describe("detectPrs", () => {
  const at = "2026-11-01";
  const history: LoggedSet[] = [
    { exerciseId: "squat", weight: 140, reps: 1, at },
    { exerciseId: "squat", weight: 120, reps: 5, at },
    { exerciseId: "bench", weight: 200, reps: 5, at },
  ];
  it("flags a rep PR and e1RM PR", () => {
    const kinds = detectPrs(history, { exerciseId: "squat", weight: 125, reps: 5, at }).map((h) => h.kind);
    expect(kinds).toEqual(["rep", "e1rm"]);
  });
  it("ignores other exercises", () => {
    expect(detectPrs(history, { exerciseId: "squat", weight: 130, reps: 5, at })[0]?.previous).toBe(120);
  });
  it("flags a heavier single as 1RM", () => {
    expect(detectPrs(history, { exerciseId: "squat", weight: 145, reps: 1, at })[0]?.kind).toBe("1rm");
  });
  it("no PR for a lighter set", () => {
    expect(detectPrs(history, { exerciseId: "squat", weight: 100, reps: 5, at })).toEqual([]);
  });
});

describe("onAccent", () => {
  it("uses white text on the deep accents only", () => {
    expect(onAccent("blue")).toBe("#ffffff");
    expect(onAccent("red")).toBe("#ffffff");
    expect(onAccent("yellow")).toBe("#111111");
    expect(onAccent("orange")).toBe("#111111");
  });
});
