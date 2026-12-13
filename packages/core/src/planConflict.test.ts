import { describe, expect, it } from "vitest";
import { resolvePlanConflict } from "../../../apps/mobile/src/lib/planConflict";

describe("plan activation conflict", () => {
  const server = { active: false, updatedAt: "2026-01-02T00:00:00Z", name: "server" };
  it("keeps newer local content while accepting the server active flag", () => {
    const local = { active: true, updatedAt: "2026-01-03T00:00:00Z", name: "local" };
    expect(resolvePlanConflict(local, server)).toEqual({ ...local, active: false });
  });
  it("takes the server row when local content is older or equally recent", () => {
    expect(resolvePlanConflict({ ...server, active: true, name: "local" }, server)).toEqual(server);
    expect(resolvePlanConflict({ ...server, active: true, updatedAt: "2026-01-01T00:00:00Z" }, server)).toEqual(server);
  });
  it("deactivates an unsynced new plan when another plan is active", () => {
    const local = { active: true, updatedAt: "2026-01-03T00:00:00Z", name: "new" };
    expect(resolvePlanConflict(local)).toEqual({ ...local, active: false });
  });
});
