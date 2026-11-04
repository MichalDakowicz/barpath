import { describe, expect, it } from "vitest";
import { addSet, bestE1rm, detectPrs, fromRow, repMaxes, setLabels, setName, toRow, type LoggedSet, type StoredSet } from "./index";

const at = "2026-11-05T10:00:00Z";
const set = (weight: number, reps: number, kind?: LoggedSet["kind"]): LoggedSet => ({ exerciseId: "squat", weight, reps, at, ...(kind ? { kind } : {}) });

describe("setLabels", () => {
  it("numbers normal sets and letters the rest", () => {
    expect(setLabels([{ kind: "warmup" }, {}, { kind: "normal" }, { kind: "failure" }, { kind: "drop" }, { kind: "cooldown" }])).toEqual(["W", "1", "2", "F", "D", "C"]);
  });
});

describe("records skip warm-ups and cool-downs", () => {
  const history = [set(100, 5), set(200, 5, "warmup"), set(150, 1, "cooldown")];
  it("leaves them out of rep maxes and e1RM", () => {
    expect(repMaxes(history).get(5)).toBe(100);
    expect(repMaxes(history).get(1)).toBeUndefined();
    expect(bestE1rm([set(200, 5, "warmup")])).toBeNull();
  });
  it("never flags them as a PR, but failure and drop sets count", () => {
    expect(detectPrs(history, set(120, 5, "warmup"))).toEqual([]);
    expect(detectPrs(history, set(120, 5, "failure")).map((h) => h.kind)).toEqual(["rep", "e1rm"]);
  });
});

describe("set kind in plans and sync", () => {
  it("adds a new set as a normal one", () => {
    expect(addSet({ exerciseId: "squat", sets: [{ reps: 10, weight: 40, kind: "warmup" }] }).sets[1]).toEqual({ reps: 10, weight: 40 });
  });
  it("round-trips through the row", () => {
    const s: StoredSet = { ...set(60, 8, "drop"), id: "a" };
    expect(toRow(s).kind).toBe("drop");
    expect(fromRow(toRow(s))).toEqual(s);
    expect(fromRow(toRow({ ...s, kind: undefined })).kind).toBeUndefined();
  });
});

describe("setName", () => {
  it("numbers normal sets and names the rest", () => {
    expect(setName("2", undefined)).toBe("Set 2");
    expect(setName("W", "warmup")).toBe("Warm-up set");
  });
});
