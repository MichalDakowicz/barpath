import { describe, expect, it } from "vitest";
import { fromRow, mergeServer, queueOp, splitBatch, toRow, judgeWrite, settleBatch, withoutLostPlan, writeOutcome, type SetOp, type StoredSet } from "./index";

const set = (id: string, at: string, weight = 100): StoredSet => ({ id, exerciseId: "squat", weight, reps: 5, at });

describe("queueOp", () => {
  it("keeps only the latest op per set", () => {
    let q: SetOp[] = [];
    q = queueOp(q, { kind: "upsert", set: set("a", "1") });
    q = queueOp(q, { kind: "upsert", set: set("b", "2") });
    q = queueOp(q, { kind: "delete", id: "a" });
    expect(q).toEqual([{ kind: "upsert", set: set("b", "2") }, { kind: "delete", id: "a" }]);
  });
});

describe("splitBatch", () => {
  it("separates upserts from deletes", () => {
    const { upserts, deletes } = splitBatch([{ kind: "upsert", set: set("a", "1") }, { kind: "delete", id: "b" }]);
    expect(upserts.map((r) => r.id)).toEqual(["a"]);
    expect(deletes).toEqual(["b"]);
  });
});

describe("row mapping", () => {
  it("round-trips and parses numeric strings", () => {
    const s = { ...set("a", "2026-11-04T10:00:00Z", 102.5), rpe: 8.5, workoutId: "w" };
    expect(fromRow(toRow(s))).toEqual(s);
    expect(fromRow({ ...toRow(s), weight: "102.50", rpe: "8.5" })).toEqual(s);
    expect(fromRow({ ...toRow(s), rpe: null }).rpe).toBeUndefined();
    expect(fromRow({ ...toRow(s), workout_id: null }).workoutId).toBeUndefined();
  });

  it("carries PR details and drops empty ones", () => {
    const s = { ...set("a", "2026-11-04T10:00:00Z", 140), bodyweight: 82.5, videoUrl: "https://youtu.be/x", plates: [25, 20, 15] };
    expect(fromRow(toRow(s))).toEqual(s);
    expect(fromRow({ ...toRow(s), bodyweight: "82.50" }).bodyweight).toBe(82.5);
    const bare = fromRow({ ...toRow(s), bodyweight: null, video_url: null, plates: [] });
    expect([bare.bodyweight, bare.videoUrl, bare.plates]).toEqual([undefined, undefined, undefined]);
  });
});

describe("mergeServer", () => {
  it("lets pending local changes win over server rows, sorted by time", () => {
    const server = [set("a", "2", 100), set("b", "1", 100)];
    const outbox: SetOp[] = [
      { kind: "upsert", set: set("a", "2", 105) },
      { kind: "delete", id: "b" },
      { kind: "upsert", set: set("c", "0") },
    ];
    expect(mergeServer(server, outbox)).toEqual([set("c", "0"), set("a", "2", 105)]);
  });
});

describe("settleBatch", () => {
  const batch = [
    { seq: 1, op: { kind: "upsert", set: set("a", "1") } as SetOp },
    { seq: 2, op: { kind: "delete", id: "b" } as SetOp },
    { seq: 3, op: { kind: "upsert", set: set("c", "2") } as SetOp },
  ];

  it("settles the upserts of a clean send", () => {
    expect(settleBatch(batch, null)).toEqual({ settled: [1, 3], refused: false, ok: true });
  });

  it("settles nothing when offline, which comes back as an empty code", () => {
    expect(settleBatch(batch, { code: "" })).toEqual({ settled: [], refused: false, ok: false });
  });

  it("settles nothing on a server error", () => {
    expect(settleBatch(batch, { code: "57014" })).toEqual({ settled: [], refused: false, ok: false });
  });

  it("asks for a one-by-one resend on a constraint error", () => {
    expect(settleBatch(batch, { code: "23503" })).toEqual({ settled: [], refused: true, ok: false });
  });
});

describe("judgeWrite", () => {
  const real = { ...set("a", "1"), workoutId: "w" };
  const skipped = { ...real, skipped: true };

  it("passes through a clean send and transient errors", () => {
    expect(judgeWrite(real, null, true)).toBe("sent");
    expect(judgeWrite(real, { code: "" }, false)).toBe("transient");
    expect(judgeWrite(real, { code: "PGRST301" }, false)).toBe("transient");
  });

  it("waits while the workout is still on the device", () => {
    expect(judgeWrite(real, { code: "23503" }, true)).toBe("transient");
  });

  it("resends a real set without its workout once the workout is gone", () => {
    expect(judgeWrite(real, { code: "23503" }, false)).toBe("detach");
  });

  it("drops skipped sets on any constraint error", () => {
    expect(judgeWrite(skipped, { code: "23503" }, false)).toBe("drop");
    expect(judgeWrite(skipped, { code: "23514" }, true)).toBe("drop");
  });

  it("parks real sets refused for any other reason", () => {
    expect(judgeWrite(real, { code: "23514" }, false)).toBe("park");
    expect(judgeWrite(set("a", "1"), { code: "23503" }, false)).toBe("park");
  });
});

describe("withoutLostPlan", () => {
  const workout = { id: "w", planId: "p", sessionId: "s", name: "Push", startedAt: "t", exercises: [] };
  const refused = { code: "23503", message: 'insert or update on table "workout" violates foreign key constraint "workout_plan_id_fkey"' };

  // Bug: a workout whose plan was undone is refused on every try, and blocks all workouts and sets behind it.
  it("sends the workout without a plan that is gone", () => {
    expect(withoutLostPlan(workout, refused, false)).toEqual({ id: "w", sessionId: "s", name: "Push", startedAt: "t", exercises: [] });
  });

  // Bug: a workout sent before its new plan, or refused for another reason, loses its plan for good.
  it("keeps the plan in every other case", () => {
    expect(withoutLostPlan(workout, refused, true)).toBeNull();
    expect(withoutLostPlan(workout, { code: "23503", message: 'violates foreign key constraint "workout_user_id_fkey"' }, false)).toBeNull();
    expect(withoutLostPlan(workout, { code: "", message: "Network request failed" }, false)).toBeNull();
  });
});

describe("writeOutcome", () => {
  it("treats no error as sent", () => {
    expect(writeOutcome(null)).toBe("sent");
  });

  it("treats constraint violations as permanent", () => {
    for (const code of ["23503", "23514", "23502", "23505"]) expect(writeOutcome({ code })).toBe("permanent");
  });

  it("retries everything else", () => {
    for (const code of ["", "57014", "PGRST301", "42501", undefined]) expect(writeOutcome({ code })).toBe("transient");
  });
});
