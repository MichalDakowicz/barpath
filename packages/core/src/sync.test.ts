import { describe, expect, it } from "vitest";
import { fromRow, mergeServer, queueOp, splitBatch, toRow, refusedSetAction, writeOutcome, type SetOp, type StoredSet } from "./index";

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

describe("refusedSetAction", () => {
  const inWorkout = { ...set("a", "1"), workoutId: "w" };

  it("keeps a real set whose workout is missing, without the workout", () => {
    expect(refusedSetAction(inWorkout, "23503")).toBe("detach");
  });

  it("drops skipped sets", () => {
    expect(refusedSetAction({ ...inWorkout, skipped: true }, "23503")).toBe("drop");
  });

  it("drops sets refused for any other reason", () => {
    expect(refusedSetAction(inWorkout, "23514")).toBe("drop");
    expect(refusedSetAction(set("a", "1"), "23503")).toBe("drop");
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
