import { beforeAll, describe, expect, it } from "vitest";
import { exerciseFromRow, musclesOf, musclesTrained, setLibrary, type ExerciseRow, type LoggedSet } from "./index";

const row = (id: string, primary_muscles: string[]): ExerciseRow => ({ id, name: id, short_name: id, accent: "orange", equipment: null, primary_muscles, movement_pattern: null, is_compound: false });

beforeAll(() =>
  setLibrary([
    row("cable_fly", ["chest"]),
    row("lat_pulldown", ["lats"]),
    row("back_extension", ["lower back"]),
    row("hip_thrust", ["glutes", "hamstrings"]),
    row("neck_curl", ["neck"]),
    row("mystery", ["nothing known"]),
    row("blank", []),
  ].map(exerciseFromRow)),
);

const set = (exerciseId: string, extra: Partial<LoggedSet> = {}): LoggedSet => ({ exerciseId, weight: 50, reps: 10, at: "2026-11-05T10:00:00.000Z", ...extra });

describe("musclesOf", () => {
  it("folds library muscles into groups", () => {
    expect(musclesOf("cable_fly")).toEqual(["chest"]);
    expect(musclesOf("lat_pulldown")).toEqual(["back"]);
    expect(musclesOf("back_extension")).toEqual(["back"]);
    expect(musclesOf("neck_curl")).toEqual(["traps"]);
    expect(musclesOf("hip_thrust")).toEqual(["glutes", "hamstrings"]);
  });
  it("knows the starter lifts, which carry no muscles on the client", () => {
    expect(musclesOf("squat")).toEqual(["quads"]);
    expect(musclesOf("pullup")).toEqual(["back"]);
  });
  it("is empty for unknown exercises and muscles", () => {
    expect(musclesOf("nope")).toEqual([]);
    expect(musclesOf("mystery")).toEqual([]);
    expect(musclesOf("blank")).toEqual([]);
  });
});

describe("musclesTrained", () => {
  it("orders by work sets and ignores warm-ups, cool-downs and skipped sets", () => {
    const sets = [
      set("bench", { kind: "warmup" }),
      set("bench"), set("bench"),
      set("squat"), set("squat"), set("squat"),
      set("cable_fly", { skipped: true }),
      set("cable_fly", { kind: "cooldown" }),
      set("ohp"),
    ];
    expect(musclesTrained(sets)).toEqual(["quads", "chest", "shoulders"]);
  });
  it("breaks ties in muscle order and stops at four", () => {
    expect(musclesTrained([set("ohp"), set("bench"), set("squat"), set("row"), set("deadlift")])).toEqual(["chest", "back", "shoulders", "quads"]);
  });
  it("is empty without work sets", () => expect(musclesTrained([set("bench", { kind: "warmup" })])).toEqual([]));
});
