import { describe, expect, it } from "vitest";
import { planFromRow, type PlanRow, type PlanSession } from "../plan";
import { createCoachClient, type CoachBackend, type CoachChange } from "./client";
import { parsePlanArgs } from "./planArgs";
import { changeRefusal } from "./planChange";

/** Stores a value the way a jsonb column does: undefined fields gone, keys in its own order. */
const jsonb = (v: unknown): unknown => {
  const walk = (x: unknown): unknown =>
    Array.isArray(x) ? x.map(walk) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1)).map(([k, y]) => [k, walk(y)])) : x;
  return walk(JSON.parse(JSON.stringify(v)));
};

type Row = Record<string, unknown> & { id: string };

/** `plan` (with its one-active-plan index) and `change_log` behind the few query-builder calls the client makes. `beforeWrite` runs once, just before the first plan write: another device getting in between. */
function server(plans: PlanRow[], ...changes: CoachChange[]) {
  const log = changes.map((c) => ({ id: c.id, kind: c.kind, status: c.status, summary: c.summary, plan_id: c.planId, before: c.before, after: c.after, created_at: c.at, updated_at: c.updatedAt }));
  const tables: Record<string, Row[]> = { plan: jsonb(plans) as Row[], change_log: jsonb(log) as Row[] };
  let clock = 0;
  const s = {
    beforeWrite: null as (() => void) | null,
    /** The nth write from now fails like a lost connection. */
    failWrite: 0,
    plan: (id: string) => tables.plan!.find((r) => r.id === id) as unknown as PlanRow | undefined,
    status: (id = changes[0]!.id) => tables.change_log!.find((r) => r.id === id)!.status,
    /** Names of the plans, the active one marked. */
    shown: () => tables.plan!.map((r) => `${r.id}${r.active ? "*" : ""}`).sort().join(" "),
    edit(id: string, patch: Partial<PlanRow>) {
      Object.assign(tables.plan!.find((r) => r.id === id)!, jsonb(patch), { updated_at: `edit-${++clock}` });
    },
    add: (r: PlanRow) => void tables.plan!.push(jsonb(r) as Row),
    drop: (id: string) => void (tables.plan = tables.plan!.filter((r) => r.id !== id)),
    plans: () => tables.plan!.map((r) => planFromRow(r as unknown as PlanRow)),
    client: null as unknown as ReturnType<typeof createCoachClient>,
  };
  const from = (table: string) => {
    let op: { kind: "select" | "update" | "delete" } | { kind: "insert"; row: Row } = { kind: "select" };
    let patch: object = {};
    const tests: ((r: Row) => boolean)[] = [];
    let one = false;
    const run = () => {
      const saved = structuredClone(tables.plan!);
      const res = exec();
      if (tables.plan!.filter((r) => r.active).length > 1) {
        tables.plan = saved;
        return { data: null, error: { code: "23505" } };
      }
      return one && res.data ? { ...res, data: res.data[0] ?? null } : res;
    };
    const exec = (): { data: Row[] | null; error: { code: string } | null } => {
      const write = op.kind !== "select";
      if (write && table === "plan") {
        const hook = s.beforeWrite;
        s.beforeWrite = null;
        hook?.();
      }
      if (write && s.failWrite && --s.failWrite === 0) return { data: null, error: { code: "" } };
      if (op.kind === "insert") {
        const row = op.row;
        if (tables[table]!.some((r) => r.id === row.id)) return { data: null, error: { code: "23505" } };
        tables[table]!.push({ ...(jsonb(row) as Row), updated_at: `write-${++clock}` });
        return { data: [], error: null };
      }
      const hit = tables[table]!.filter((r) => tests.every((t) => t(r)));
      if (op.kind === "update") for (const r of hit) Object.assign(r, jsonb(patch), table === "plan" ? { updated_at: `write-${++clock}` } : {});
      if (op.kind === "delete") tables[table] = tables[table]!.filter((r) => !hit.includes(r));
      return { data: structuredClone(hit), error: null };
    };
    const q = {
      select: () => q,
      single: () => ((one = true), q),
      update: (p: object) => ((op = { kind: "update" }), (patch = p), q),
      delete: () => ((op = { kind: "delete" }), q),
      insert: (row: Row) => ((op = { kind: "insert", row }), q),
      eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
      then: (ok: (r: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
    };
    return q;
  };
  s.client = createCoachClient({ url: "", anonKey: "", accessToken: async () => null, fetch, from } satisfies CoachBackend);
  return s;
}

const bench = (n: number, weight = 100): PlanSession[] => [{ id: "a", name: "Push", exercises: [{ exerciseId: "bench", rest: 120, sets: Array.from({ length: n }, () => ({ reps: 5, weight, rir: 2 })) }] }];
const row = (id: string, sessions: PlanSession[], over: Partial<PlanRow> = {}): PlanRow => ({ id, name: "P", training_days: [1, 3], active: true, sessions, blocks: [], cycle_start: null, updated_at: `${id}-0`, ...over });
const change = (over: Partial<CoachChange> = {}): CoachChange => ({ id: "c", kind: "plan", status: "applied", summary: "More bench", planId: "p", before: jsonb(bench(3)), after: jsonb(bench(4)), at: "2026-01-05T10:00:00.000Z", updatedAt: "2026-01-05T10:00:01.000Z", ...over });
const setCount = (r: PlanRow | undefined) => r?.sessions[0]?.exercises[0]?.sets.length;

describe("undo of a change to a plan", () => {
  // Bug: undo wrote the old sessions over an edit made after the change (by hand, over MCP, on another device).
  it("is refused and leaves the plan alone when the sessions were edited since", async () => {
    const s = server([row("p", bench(4))], change());
    s.edit("p", { sessions: bench(4, 110) });
    expect(await s.client.settlePlan(change())).toBe(false);
    expect(s.plan("p")!.sessions).toEqual(jsonb(bench(4, 110)));
    expect(s.status()).toBe("applied");
    expect(changeRefusal(change(), s.plans())).toMatch(/changed after this/);
  });

  // Bug: the check passes, another device saves, and the undo then overwrites it.
  it("does not overwrite an edit that lands between the check and the write", async () => {
    const s = server([row("p", bench(4))], change());
    s.beforeWrite = () => s.edit("p", { sessions: bench(6) });
    expect(await s.client.settlePlan(change())).toBe(false);
    expect(setCount(s.plan("p"))).toBe(6);
  });

  // Bug: comparing text or time stamps refuses an undo although nothing changed; writing the whole row loses a rename.
  it("goes ahead when only the key order, the time stamp or other columns differ, and keeps those columns", async () => {
    const shuffled = [{ exercises: [{ sets: bench(4)[0]!.exercises[0]!.sets.map((x) => ({ rir: x.rir, weight: x.weight, reps: x.reps, kind: undefined })), rest: 120, exerciseId: "bench" }], name: "Push", id: "a" }];
    const s = server([row("p", bench(4))], change({ after: shuffled }));
    s.beforeWrite = () => s.edit("p", { name: "Renamed" });
    expect(await s.client.settlePlan(change({ after: shuffled }))).toBe(true);
    expect(s.plan("p")).toMatchObject({ name: "Renamed", active: true, sessions: jsonb(bench(3)) });
    expect(s.status()).toBe("undone");
  });

  // Bug: the plan is put back but the status write fails; the retry then calls the plan "changed" and the card is stuck.
  it("finishes on a second try after the status write was lost", async () => {
    const s = server([row("p", bench(4))], change());
    s.failWrite = 2;
    await expect(s.client.settlePlan(change())).rejects.toThrow();
    expect(await s.client.settlePlan(change())).toBe(true);
    expect([setCount(s.plan("p")), s.status()]).toEqual([3, "undone"]);
  });

  // Bug: an old card on another screen undoes a change a second time, over what was accepted since.
  it("does nothing when it was undone elsewhere already", async () => {
    const s = server([row("p", bench(4))], change({ status: "undone" }));
    expect(await s.client.settlePlan(change())).toBe(true);
    expect(setCount(s.plan("p"))).toBe(4);
  });
});

describe("accepting a change to a plan", () => {
  // Bug: a proposal accepted on a device with an old copy of the plan throws away what another device saved.
  it("is refused when the plan on the server is no longer the one the proposal was made for", async () => {
    const proposed = change({ status: "proposed" });
    const s = server([row("p", bench(3))], proposed);
    s.beforeWrite = () => s.edit("p", { sessions: bench(5) });
    expect(await s.client.settlePlan(proposed)).toBe(false);
    expect([setCount(s.plan("p")), s.status()]).toEqual([5, "proposed"]);
    expect(changeRefusal(proposed, s.plans())).toMatch(/can't be applied/);
  });

  // Bug: the plan is changed but the status write fails; the retry then calls the plan edited and refuses.
  it("finishes on a second try after the status write was lost", async () => {
    const proposed = change({ status: "proposed" });
    const s = server([row("p", bench(3))], proposed);
    s.failWrite = 2;
    await expect(s.client.settlePlan(proposed)).rejects.toThrow();
    expect(await s.client.settlePlan(proposed)).toBe(true);
    expect([setCount(s.plan("p")), s.status()]).toEqual([4, "applied"]);
  });
});

describe("rejecting", () => {
  const proposed = change({ status: "proposed" });

  // Bug: reject touches a plan the change never reached.
  it("only marks a change that is not in the plan", async () => {
    const s = server([row("p", bench(3))], proposed);
    s.edit("p", { sessions: bench(6) });
    expect(await s.client.rejectPlan(proposed)).toBe(true);
    expect([setCount(s.plan("p")), s.status()]).toEqual([6, "rejected"]);
  });

  // Bug: the change is marked rejected and stays in the plan (a rejected deload is then never restored).
  it("takes the change out again after an accept that was cut off", async () => {
    const s = server([row("p", bench(3))], proposed);
    s.failWrite = 2;
    await expect(s.client.settlePlan(proposed)).rejects.toThrow();
    expect(await s.client.rejectPlan(proposed)).toBe(true);
    expect([setCount(s.plan("p")), s.status()]).toEqual([3, "undone"]);
  });

  // Bug: an old card still offers Reject for a change accepted on another screen, and it stays in the plan as rejected.
  it("undoes a change accepted elsewhere, unless the plan was edited since", async () => {
    const s = server([row("p", bench(4))], change());
    expect(await s.client.rejectPlan(proposed)).toBe(true);
    expect([setCount(s.plan("p")), s.status()]).toEqual([3, "undone"]);
    const edited = server([row("p", bench(6))], change());
    expect(await edited.client.rejectPlan(proposed)).toBe(false);
    expect([setCount(edited.plan("p")), edited.status()]).toEqual([6, "applied"]);
  });
});

describe("a change that made a new plan", () => {
  const cycle = [{ id: "b1", kind: "accumulation" as const, weeks: 4 }];
  const proposed = change({ id: "new", planId: null, status: "proposed", before: { activePlanId: "old" }, after: jsonb({ name: "Strength", trainingDays: [1, 3], sessions: bench(4), blocks: cycle }) });
  const applied: CoachChange = { ...proposed, status: "applied", updatedAt: "2099-01-01T00:00:00.000Z" };
  const accepted = async () => {
    const s = server([row("old", bench(3))], proposed);
    expect(await s.client.settlePlan(proposed)).toBe(true);
    return s;
  };

  // Bug: accept or undo sends this device's old copy of the plan it switches off or on; or undo leaves no plan active.
  it("only switches the old plan off and on again", async () => {
    const s = await accepted();
    expect([s.plan("old")!.active, s.plan("new")!.active, s.status()]).toEqual([false, true, "applied"]);
    s.edit("old", { sessions: bench(5) });
    expect(await s.client.settlePlan(applied)).toBe(true);
    expect([s.plan("new"), s.plan("old")!.active, setCount(s.plan("old")), s.status()]).toEqual([undefined, true, 5, "undone"]);
  });

  // Bug: a plan the model wrote is stored in a form that accepting tidies up, so its undo always says "changed after this".
  it("accepts and undoes a plan the coach wrote itself", async () => {
    let id = 0;
    const sets = [{ reps: 5, kind: "warmup", weight: 40 }, { reps: 5, weight: 82.54, rir: 1.5, note: "slow" }];
    const { name, trainingDays, sessions, blocks } = parsePlanArgs(
      { name: "  Meet prep ", training_days: [5, 1], sessions: [{ name: " Day 1 ", exercises: [{ exerciseId: "bench", rest: 95.5, sets }, { exerciseId: "row", sets: [{ reps: 10 }] }] }, { name: "Day 2", exercises: [] }], blocks: [{ id: "x", kind: "deload", weeks: 1 }] },
      () => `s${++id}`,
    );
    const own = { ...proposed, after: jsonb({ name, trainingDays, sessions, blocks }) };
    const s = server([row("old", bench(3))], own);
    expect(await s.client.settlePlan(own)).toBe(true);
    expect(s.plan("new")).toMatchObject({ name: "Meet prep", active: true, training_days: [1, 5] });
    expect(changeRefusal({ ...own, status: "applied", updatedAt: applied.updatedAt }, s.plans())).toBeNull();
    expect(await s.client.settlePlan({ ...own, status: "applied", updatedAt: applied.updatedAt })).toBe(true);
    expect([s.shown(), s.status()]).toEqual(["old*", "undone"]);
  });

  // Bug: undo brings back the plan that was active when the coach proposed, not the one the accept switched off.
  it("brings back the plan that was active when it was accepted", async () => {
    const s = server([row("old", bench(3), { active: false }), row("b", bench(2))], proposed);
    expect(await s.client.settlePlan(proposed)).toBe(true);
    s.drop("old");
    expect(await s.client.settlePlan(applied)).toBe(true);
    expect(s.shown()).toBe("b*");
  });
  it("goes back one plan at a time after two were accepted with none before", async () => {
    const [n1, n2] = ["n1", "n2"].map((id) => ({ ...proposed, id, before: { activePlanId: null } })) as [CoachChange, CoachChange];
    const s = server([], n1, n2);
    for (const c of [n1, n2]) expect(await s.client.settlePlan(c)).toBe(true);
    expect(await s.client.settlePlan({ ...n2, status: "applied" })).toBe(true);
    expect(s.shown()).toBe("n1*");
    expect(await s.client.settlePlan({ ...n1, status: "applied" })).toBe(true);
    expect(s.shown()).toBe("");
  });

  // Bug: undo switches off a plan chosen after the new one was deleted, or fails on it for good.
  it("leaves a plan chosen later active", async () => {
    const s = await accepted();
    s.drop("new");
    s.edit("old", { active: false });
    const b = row("b", bench(2));
    s.add(b);
    expect(await s.client.settlePlan(applied)).toBe(true);
    expect([s.shown(), s.status()]).toEqual(["b* old", "undone"]);
  });

  // Bug: another device switches plans during the accept, and undo later brings back the wrong one.
  it("remembers a plan that was made active during the accept", async () => {
    const s = server([row("old", bench(3)), row("b", bench(2), { active: false })], proposed);
    s.beforeWrite = () => {
      s.edit("old", { active: false });
      s.edit("b", { active: true });
    };
    expect(await s.client.settlePlan(proposed)).toBe(true);
    expect(s.shown()).toBe("b new* old");
    expect(await s.client.settlePlan(applied)).toBe(true);
    expect(s.shown()).toBe("b* old");
  });

  // Bug: an accept cut off at any write can't be finished, forgets the plan to bring back, or is marked rejected with the new plan in place.
  describe.each([1, 2, 3, 4, 5])("after an accept cut off at write %i", (n) => {
    const none = { ...proposed, before: { activePlanId: null } };
    const cutOff = async () => {
      const s = server([row("old", bench(3))], none);
      s.failWrite = n;
      await expect(s.client.settlePlan(none)).rejects.toThrow();
      return s;
    };
    it("a second accept finishes it, and undo still works", async () => {
      const s = await cutOff();
      expect(await s.client.settlePlan(none)).toBe(true);
      expect([s.shown(), s.status()]).toEqual(["new* old", "applied"]);
      expect(await s.client.settlePlan({ ...none, status: "applied" })).toBe(true);
      expect([s.shown(), s.status()]).toEqual(["old*", "undone"]);
    });
    it("reject leaves the plans as they were", async () => {
      const s = await cutOff();
      expect(await s.client.rejectPlan(none)).toBe(true);
      expect(s.shown()).toBe("old*");
      expect(["rejected", "undone"]).toContain(s.status());
    });
  });

  // Bug: undo deletes a new plan together with the lifter's edits to it, or switches away from a plan chosen later.
  it.each<[string, Partial<PlanRow>]>([
    ["sessions", { sessions: bench(6) }],
    ["name", { name: "Mine" }],
    ["days", { training_days: [2, 4] }],
    ["cycle removed", { blocks: [], cycle_start: null }],
    ["cycle restarted", { cycle_start: "2099-02-01T00:00:00.000Z" }],
    ["switched off", { active: false }],
  ])("is not deleted once it was edited (%s)", async (_, patch) => {
    const s = await accepted();
    s.beforeWrite = () => s.edit("new", patch);
    expect(await s.client.settlePlan(applied)).toBe(false);
    expect(s.plan("new")).toMatchObject(patch);
    expect(s.plan("old")!.active).toBe(false);
  });

  // Bug: undo deletes the new plan although the old one is gone, which leaves the lifter with nothing.
  it("stays when the plan to bring back no longer exists", async () => {
    const s = await accepted();
    s.drop("old");
    expect(await s.client.settlePlan(applied)).toBe(false);
    expect(s.plan("new")).toBeDefined();
    expect(changeRefusal(applied, s.plans())).toMatch(/before this no longer exists/);
  });

  // Bug: the connection drops after the delete; the retry must still bring the old plan back.
  it("brings the old plan back on a second try", async () => {
    const s = await accepted();
    s.failWrite = 2;
    await expect(s.client.settlePlan(applied)).rejects.toThrow();
    expect(await s.client.settlePlan(applied)).toBe(true);
    expect([s.plan("old")!.active, s.status()]).toEqual([true, "undone"]);
  });
});

// Bug: deleting a plan clears plan_id on its changes, so they looked like new plans with an Undo that did nothing.
it("says so when the plan a change was for is gone", () => {
  expect(changeRefusal(change({ planId: null }), [])).toMatch(/no longer exists/);
});
