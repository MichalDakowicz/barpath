import assert from "node:assert/strict";
import { test } from "node:test";
import { coachTools } from "../coach/tools.ts";

const now = () => new Date("2026-11-25T12:00:00Z");

/** One lifter with a single logged set of their own custom exercise. */
function lifter(exercise: string, muscle: string) {
  const rows: Record<string, unknown[]> = {
    workout_set: [{ id: "s", exercise_id: exercise, weight: 20, reps: 10, rpe: null, performed_at: "2026-11-24T10:00:00Z" }],
    exercise: [{ id: exercise, name: exercise, short_name: exercise, accent: "pink", equipment: null, primary_muscles: [muscle], movement_pattern: null, is_compound: false }],
  };
  return coachTools({
    from(table: string) {
      const data = rows[table] ?? [];
      const query: Record<string, unknown> = { then: (resolve: (r: unknown) => void) => resolve({ data, error: null }) };
      for (const step of ["select", "order", "limit", "gte", "eq", "in", "range", "overrideTypes"]) query[step] = () => query;
      query.maybeSingle = () => ({ ...query, then: (resolve: (r: unknown) => void) => resolve({ data: data[0] ?? null, error: null }) });
      return query;
    },
  } as unknown as Parameters<typeof coachTools>[0], now);
}

// Bug: a library shared by the worker, so the lifter who loads theirs last decides everyone's muscles.
test("two lifters calculating at once each count their own custom exercise", async () => {
  const [a, b] = [lifter("custom_curl", "biceps"), lifter("custom_raise", "calves")];
  const volumes = await Promise.all([a("weekly_volume", {}), b("weekly_volume", {})]);
  assert.deepEqual(volumes, [
    { days: 7, muscles: [{ muscle: "biceps", sets: 1 }] },
    { days: 7, muscles: [{ muscle: "calves", sets: 1 }] },
  ]);

  const reports = (await Promise.all([a("get_feedback", {}), b("get_feedback", {})])) as { weekly_sets: { muscle: string; sets_last_7_days: number }[] }[];
  assert.deepEqual(reports.map((r) => r.weekly_sets.filter((m) => m.sets_last_7_days).map((m) => m.muscle)), [["biceps"], ["calves"]]);
});

/** A server that answers with at most 1000 rows and, like Postgres, promises no order among equal sort keys. */
function longHistory(count: number) {
  // An import: every set of a day has the same time. The oldest set is the heaviest.
  const all = Array.from({ length: count }, (_, i) => ({
    id: `s${i}`, exercise_id: "squat", weight: i === count - 1 ? 200 : 100, reps: 5, rpe: null,
    performed_at: new Date(now().getTime() - 3_600_000 - Math.floor(i / 300) * 86_400_000).toISOString(),
  }));
  let requests = 0;
  const db = {
    from(table: string) {
      let data: Record<string, unknown>[] = table === "workout_set" ? all : [];
      const keys: string[] = [];
      let [from, to] = [0, Infinity];
      const query: Record<string, unknown> = {
        order: (key: string) => (keys.push(key), query),
        gte: (key: string, value: string) => ((data = data.filter((r) => String(r[key]) >= value)), query),
        range: (a: number, b: number) => (([from, to] = [a, b]), query),
        limit: (n: number) => ((to = n - 1), query),
        then(resolve: (r: unknown) => void) {
          if (table === "workout_set") requests++;
          const ties = keys.includes("id") || requests % 2 ? 1 : -1;
          const rows = [...data].sort((a, b) => String(b.performed_at).localeCompare(String(a.performed_at)) || ties * String(a.id).localeCompare(String(b.id)));
          resolve({ data: rows.slice(from, Math.min(to + 1, from + 1000)), error: null });
        },
      };
      for (const step of ["select", "eq", "in", "overrideTypes"]) query[step] = () => query;
      query.maybeSingle = () => ({ ...query, then: (resolve: (r: unknown) => void) => resolve({ data: null, error: null }) });
      return query;
    },
  };
  return { run: coachTools(db as unknown as Parameters<typeof coachTools>[0], now), requests: () => requests };
}

// Bugs: only the newest 1000 sets are read, so old records vanish and volume is too low; or pages in no fixed
// order, which skip some sets and count others twice.
test("records and volume cover a history longer than one server response", async () => {
  const { run } = longHistory(2500);
  const [squat] = (await run("get_prs", {})) as { rep_maxes: Record<string, number> }[];
  assert.equal(squat?.rep_maxes[5], 200);
  assert.deepEqual(await run("weekly_volume", { days: 90 }), { days: 90, muscles: [{ muscle: "quadriceps", sets: 2500 }] });
});

// Bug: paging a small read, so every get_history costs extra requests or returns more than asked.
test("a small history read is one request", async () => {
  const { run, requests } = longHistory(2500);
  assert.equal(((await run("get_history", { limit: 50 })) as unknown[]).length, 50);
  assert.equal(requests(), 1);
});

// Bugs: a plan the coach wrote itself skips the checks (an exercise that does not exist, or one the lifter
// avoids, ends up in their plan), or is stored in a shape the card cannot accept; or a minor gets a max test week.
test("a plan of the coach's own is checked and stored as a new-plan proposal", async () => {
  const stored: Record<string, unknown>[] = [];
  let birth_year = 1990;
  const db = {
    from(table: string) {
      const rows: Record<string, unknown[]> = { exercise: [{ id: "squat", name: "Squat" }, { id: "row", name: "Row" }], exercise_pref: [{ id: "row" }] };
      let data = rows[table] ?? [];
      const query: Record<string, unknown> = {
        in: (_: string, ids: string[]) => ((data = data.filter((r) => ids.includes((r as { id: string }).id))), query),
        insert: (row: Record<string, unknown>) => (stored.push(row), query),
        then: (resolve: (r: unknown) => void) => resolve({ data, error: null }),
        maybeSingle: () => Object.assign(Promise.resolve({ data: { id: "old-plan", birth_year }, error: null }), { overrideTypes() { return this; } }),
        single: async () => ({ data: { id: "change" }, error: null }),
      };
      for (const step of ["select", "eq"]) query[step] = () => query;
      return query;
    },
  };
  const run = coachTools(db as unknown as Parameters<typeof coachTools>[0], now);
  const plan = (exerciseId: string, more = {}) => ({ name: "Base", training_days: [3, 1], sessions: [{ name: "A", exercises: [{ exerciseId, sets: [{ reps: 5, rir: 2 }] }] }], ...more });

  await assert.rejects(run("propose_plan", plan("made_up")), /unknown exercise ids: made_up/);
  await assert.rejects(run("propose_plan", plan("row")), /avoids: row/);
  await assert.rejects(run("propose_plan", plan("squat", { sessions: [{ name: "A", exercises: [] }] })), /no exercises/);
  await assert.rejects(run("propose_plan", plan("squat", { blocks: [{ kind: "nonsense", weeks: 4 }] })), /blocks/);
  assert.deepEqual(stored, []);

  await run("propose_plan", plan("squat", { blocks: [{ kind: "accumulation", weeks: 4 }] }));
  const [{ after, ...row }] = stored as { after: { name: string; trainingDays: number[]; sessions: { id: string }[]; blocks: { id: string; kind: string }[] } }[];
  assert.deepEqual(row, { kind: "plan", status: "proposed", summary: "New plan: Base, 1 sessions a week", plan_id: null, before: { activePlanId: "old-plan" } });
  assert.deepEqual([after.name, after.trainingDays, after.blocks[0].kind], ["Base", [1, 3], "accumulation"]);
  assert.ok(after.sessions[0].id && after.blocks[0].id);

  const peak = plan("squat", { blocks: [{ kind: "accumulation", weeks: 4 }, { kind: "test", weeks: 1 }] });
  await run("propose_plan", peak);
  // now() is in 2026: 18 years since 2008 can still mean 17.
  for (birth_year of [2009, 2008]) await assert.rejects(run("propose_plan", peak), /under 18/);
  assert.equal(stored.length, 2);
});

// Bug: a plan built by code gives a minor max attempts, whichever provider answers, because the birth year never gets to the generator.
test("generate_plan and its draft have no strength cycle for someone who can be under 18", async () => {
  const drafts = async (birth_year: number | null) => {
    const stored: { after: { blocks: unknown[] } }[] = [];
    const db = {
      from(table: string) {
        let data: unknown[] = table === "profile" ? [{ goal: "strength", birth_year }] : [];
        const query: Record<string, unknown> = {
          in: (_: string, ids: string[]) => ((data = ids.map((id) => ({ id, name: id }))), query),
          insert: (row: (typeof stored)[number]) => (stored.push(row), query),
          then: (resolve: (r: unknown) => void) => resolve({ data, error: null }),
          maybeSingle: () => ((data = data[0] as unknown[] ?? null), query),
          single: async () => ({ data: { id: "change" }, error: null }),
        };
        for (const step of ["select", "eq", "order", "range", "overrideTypes"]) query[step] = () => query;
        return query;
      },
    };
    const run = coachTools(db as unknown as Parameters<typeof coachTools>[0], now);
    const draft = (await run("generate_plan_draft", { days_per_week: 3 })) as { blocks: unknown[] };
    const plan = (await run("generate_plan", { days_per_week: 3 })) as { notes: string[] };
    return [draft.blocks.length, stored[0]!.after.blocks.length, plan.notes.some((n) => n.includes("under 18"))];
  };
  assert.deepEqual(await drafts(2009), [0, 0, true]);
  assert.deepEqual(await drafts(2008), [0, 0, true]);
  assert.deepEqual(await drafts(2007), [6, 6, false]);
  assert.deepEqual(await drafts(null), [6, 6, false]);
});

// Bugs: every calculation reads the same 90 days of sets again, a dozen times in one planner run; or one failed read breaks all later ones.
test("calculations of one turn share one read, and a failed read is tried again", async () => {
  const reads: string[] = [];
  let down = true;
  const db = {
    from(table: string) {
      reads.push(table);
      const result = () => (down ? { data: null, error: {} } : { data: [], error: null });
      const query: Record<string, unknown> = { then: (resolve: (r: unknown) => void) => resolve(result()) };
      for (const step of ["select", "eq", "gte", "order", "range", "overrideTypes"]) query[step] = () => query;
      query.maybeSingle = () => ({ ...query, then: (resolve: (r: unknown) => void) => resolve({ ...result(), data: null }) });
      return query;
    },
  };
  const run = coachTools(db as unknown as Parameters<typeof coachTools>[0], now);
  await assert.rejects(run("weekly_volume", {}));
  down = false;
  reads.length = 0;
  await Promise.all([run("weekly_volume", {}), run("weekly_volume", { days: 14 })]);
  await run("weekly_volume", {});
  assert.deepEqual(reads.sort(), ["gym", "profile", "workout_set"]);
});
