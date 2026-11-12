import { describe, expect, it } from "vitest";
import { PROFILE_DEFAULTS, profileFromRow, type ProfileRow } from "./profile";

describe("profileFromRow", () => {
  it("turns numeric strings into numbers and keeps nulls", () => {
    const row: ProfileRow = { ...PROFILE_DEFAULTS, bar_kg: "17.5", bodyweight_kg: "82.5", height_cm: null };
    const p = profileFromRow(row);
    expect(p.bar_kg).toBe(17.5);
    expect(p.bodyweight_kg).toBe(82.5);
    expect(p.height_cm).toBeNull();
  });

  it("keeps numbers as they are", () => {
    expect(profileFromRow({ ...PROFILE_DEFAULTS, bodyweight_kg: 90 }).bodyweight_kg).toBe(90);
  });
});
