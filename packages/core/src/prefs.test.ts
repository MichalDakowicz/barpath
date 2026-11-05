import { describe, expect, it } from "vitest";
import { byPref, EXERCISES, prefFromRow, prefOf, prefToRow, type ExercisePref } from "./index";

const prefs: ExercisePref[] = [
  { id: "bench", pref: "avoid", updatedAt: "a" },
  { id: "row", pref: "like", updatedAt: "a" },
  { id: "ohp", pref: "dislike", updatedAt: "a" },
];

describe("exercise prefs", () => {
  it("puts liked lifts first and avoided ones last, keeping the rest in order", () => {
    expect(byPref(EXERCISES, prefs).map((e) => e.id)).toEqual(["row", "squat", "deadlift", "pullup", "ohp", "bench"]);
  });

  it("looks a pref up and round-trips the row", () => {
    expect(prefOf(prefs, "bench")).toBe("avoid");
    expect(prefOf(prefs, "squat")).toBeUndefined();
    expect(prefFromRow({ ...prefToRow(prefs[0]!), updated_at: "a" })).toEqual(prefs[0]);
  });
});
