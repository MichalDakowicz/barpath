import { describe, expect, it } from "vitest";
import { activateGym, dumbbellFor, gymFromProfile, gymFromRow, gymToRow, newGym, PROFILE_DEFAULTS, setPlateCount, stackFor, withGym } from "./index";

const NOW = "2026-11-05T12:00:00Z";

describe("gyms", () => {
  it("builds templates with what they'd have", () => {
    expect(newGym("home_barbell", "g", NOW).bars).toEqual([20]);
    expect(newGym("dumbbells", "g", NOW).plates).toEqual([]);
    expect(newGym("calisthenics", "g", NOW).equipment).toContain("rings");
    expect(newGym("commercial", "g", NOW).dumbbells).toEqual({ min: 2.5, max: 50, step: 2.5 });
  });

  it("lets the active gym's bar and plates win over the profile", () => {
    const home = { ...newGym("home_barbell", "g", NOW), bars: [15] };
    const p = withGym(PROFILE_DEFAULTS, home);
    expect([p.bar_kg, p.plates]).toEqual([15, home.plates]);
    expect(withGym(PROFILE_DEFAULTS, null)).toBe(PROFILE_DEFAULTS);
    expect(withGym(PROFILE_DEFAULTS, newGym("dumbbells", "d", NOW)).bar_kg).toBe(PROFILE_DEFAULTS.bar_kg);
  });

  it("keeps one gym active and carries the profile's setup into the first gym", () => {
    const gyms = activateGym([gymFromProfile(PROFILE_DEFAULTS, "a", NOW), newGym("dumbbells", "b", NOW)], "b");
    expect(gyms.map((g) => g.active)).toEqual([false, true]);
    expect(gyms[0]!.plates).toBe(PROFILE_DEFAULTS.plates);
  });

  it("edits plate counts", () => {
    const p = setPlateCount([{ kg: 20, count: 4 }], 25, 2);
    expect(p).toEqual([{ kg: 25, count: 2 }, { kg: 20, count: 4 }]);
    expect(setPlateCount(p, 20, 0)).toEqual([{ kg: 25, count: 2 }]);
  });

  it("rounds dumbbells and stacks down to what exists", () => {
    const r = { min: 2, max: 24, step: 2 };
    expect([dumbbellFor(13, r), dumbbellFor(1, r), dumbbellFor(40, r)]).toEqual([12, 2, 24]);
    expect([stackFor(47, 5), stackFor(3, 5)]).toEqual([45, 5]);
  });

  it("round-trips the server row", () => {
    const g = { ...newGym("commercial", "g", NOW), active: true };
    expect(gymFromRow(gymToRow(g))).toEqual(g);
  });
});
