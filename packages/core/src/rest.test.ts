import { describe, expect, it } from "vitest";
import { adjustRest, clock, restFor, restLeft, startRest, stepRest } from "./index";

describe("restFor", () => {
  it("uses the plan's rest, then the exercise default, then two minutes", () => {
    expect(restFor({ exerciseId: "squat", rest: 90 })).toBe(90);
    expect(restFor({ exerciseId: "squat" })).toBe(180);
    expect(restFor({ exerciseId: "unknown" })).toBe(120);
  });

  it("steps by 15 s within 0:15–10:00", () => {
    expect(stepRest(90, 1)).toBe(105);
    expect(stepRest(15, -1)).toBe(15);
    expect(stepRest(600, 1)).toBe(600);
  });
});

describe("rest timer", () => {
  const t = startRest("bench", 90, 1_000_000);

  it("counts whole seconds left, rounded up", () => {
    expect(restLeft(t, 1_000_000)).toBe(90);
    expect(restLeft(t, 1_000_000 + 89_500)).toBe(1);
    expect(restLeft(t, 1_000_000 + 95_000)).toBe(0);
  });

  it("adds and takes off time from what is left", () => {
    const later = 1_000_000 + 30_000;
    const plus = adjustRest(t, 15, later);
    expect(restLeft(plus, later)).toBe(75);
    expect(plus.total).toBe(105);
    expect(restLeft(adjustRest(t, -15, later), later)).toBe(45);
  });

  it("ends the rest when more is taken off than is left", () => {
    const later = 1_000_000 + 80_000;
    expect(restLeft(adjustRest(t, -15, later), later)).toBe(0);
  });

  it("formats a clock", () => {
    expect(clock(65)).toBe("1:05");
    expect(clock(0)).toBe("0:00");
    expect(clock(600)).toBe("10:00");
  });
});
