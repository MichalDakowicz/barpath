import { describe, expect, it } from "vitest";
import { MUSCLES, defaultLandmarks, landmarkFromRow, landmarkToRow, landmarksFor } from "./index";

describe("landmarks", () => {
  it("scales with experience and keeps MEV below MRV", () => {
    for (const exp of ["lt1", "1to3", "3to5", "5plus"] as const) {
      for (const m of MUSCLES) {
        const l = defaultLandmarks(exp)[m];
        expect(l.mev).toBeGreaterThanOrEqual(2);
        expect(l.mrv).toBeGreaterThan(l.mev);
      }
    }
    expect(defaultLandmarks("lt1").chest).toEqual({ mev: 5, mrv: 12 });
    expect(defaultLandmarks("3to5").chest).toEqual({ mev: 8, mrv: 22 });
    expect(defaultLandmarks("5plus").chest.mrv).toBeGreaterThan(defaultLandmarks("3to5").chest.mrv);
  });
  it("treats unknown experience as one to three years", () => expect(defaultLandmarks(null)).toEqual(defaultLandmarks("1to3")));
  it("merges overrides, a missing side keeping the default", () => {
    const l = landmarksFor("1to3", [{ muscle: "chest", mev: 10 }, { muscle: "back", mrv: 30 }]);
    expect(l.chest).toEqual({ mev: 10, mrv: 18 });
    expect(l.back).toEqual({ mev: 6, mrv: 30 });
    expect(l.quads).toEqual(defaultLandmarks("1to3").quads);
  });
  it("raises MRV to meet an MEV override above it", () => expect(landmarksFor("1to3", [{ muscle: "chest", mev: 25 }]).chest).toEqual({ mev: 25, mrv: 25 }));
  it("maps rows both ways and skips unknown muscles", () => {
    expect(landmarkFromRow({ muscle: "chest", mev: 8, mrv: null })).toEqual({ muscle: "chest", mev: 8 });
    expect(landmarkFromRow({ muscle: "neck", mev: 1, mrv: 2 })).toBeNull();
    expect(landmarkToRow({ muscle: "chest", mev: 8 })).toEqual({ muscle: "chest", mev: 8, mrv: null });
  });
});
