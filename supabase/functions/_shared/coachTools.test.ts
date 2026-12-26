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
    { days: 7, muscles: [{ muscle: "biceps", sets: 1 }], groups: [{ group: "biceps", covers: "biceps", sets: 1 }] },
    { days: 7, muscles: [{ muscle: "calves", sets: 1 }], groups: [{ group: "calves", covers: "calves", sets: 1 }] },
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
  assert.deepEqual(await run("weekly_volume", { days: 90 }), { days: 90, muscles: [{ muscle: "quadriceps", sets: 2500 }], groups: [{ group: "quads", covers: "quadriceps, adductors", sets: 2500 }] });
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
      for (const step of ["select", "eq", "order", "limit"]) query[step] = () => query;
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
        for (const step of ["select", "eq", "order", "limit", "range", "overrideTypes"]) query[step] = () => query;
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

/** A lifter whose tables are kept in memory: inserts are stored and read back, notes newest first. */
function store(tables: Record<string, Record<string, unknown>[]>) {
  const db = {
    from(table: string) {
      const all = (tables[table] ??= []);
      let data = table === "coach_note" ? [...all].reverse() : all;
      const done = (rows: unknown) => ({ data: rows, count: data.length, error: null });
      const query: Record<string, unknown> = {
        in: (key: string, ids: string[]) => ((data = data.filter((r) => ids.includes(String(r[key])))), query),
        insert: (row: Record<string, unknown>) => (all.push({ id: `${table}-${all.length}`, created_at: now().toISOString(), ...row }), query),
        then: (resolve: (r: unknown) => void) => resolve(done(data)),
        maybeSingle: () => Object.assign(Promise.resolve(done(data[0] ?? null)), { overrideTypes() { return this; } }),
        single: async () => done(all.at(-1)),
      };
      for (const step of ["select", "eq", "order", "limit", "range", "gte", "not", "overrideTypes"]) query[step] = () => query;
      return query;
    },
  };
  return { tables, run: (planner = false, day?: string, said?: string[], zone?: string, at = now) => coachTools(db as unknown as Parameters<typeof coachTools>[0], at, day, planner, said, zone) };
}
const exercise = (id: string, muscle: string) => ({ id, name: id, short_name: id, accent: "red", equipment: "barbell", primary_muscles: [muscle], secondary_muscles: [], movement_pattern: null, is_compound: true });

// Bug: the coach had a best e1RM without its set, so it made one up (100 x 6 on 3 Dec), and called 160 x 3 the best with 160 x 4 in the log.
test("records name the set and the date behind them", async () => {
  const set = (exercise_id: string, weight: number, reps: number, rpe: number | null, day: string) => ({ id: `${exercise_id}${day}${reps}`, exercise_id, weight, reps, rpe, performed_at: `${day}T10:00:00Z` });
  const { run } = store({ workout_set: [
    set("squat", 100, 6, 7.5, "2026-12-03"), set("squat", 120, 5, 9, "2026-11-30"), set("squat", 120, 4, 10, "2026-12-21"),
    set("deadlift", 160, 3, 8, "2026-12-15"), set("deadlift", 155, 5, 8, "2026-12-08"), set("deadlift", 160, 4, 8.5, "2026-12-22"),
  ] });
  const [deadlift, squat] = (await run()("get_prs", {})) as { best_e1rm: number; best_e1rm_set: string; best_sets: string[] }[];
  assert.equal(squat!.best_e1rm_set, "120 kg x 5 at RPE 9 on 2026-11-30");
  // Bug: the words say 191.2 where the picture and Records say 191; or a load is worked out from the rounded number.
  const [shown] = (await run(false, undefined, ["hi"])("get_prs", {})) as { best_e1rm: number; e1rm_for_calc_load: number }[];
  assert.deepEqual([deadlift!.best_e1rm, shown!.best_e1rm, shown!.e1rm_for_calc_load], [191.2, 191, 191.2]);
  assert.deepEqual(deadlift!.best_sets, ["160 kg x 4 at RPE 8.5 on 2026-12-22", "155 kg x 5 at RPE 8 on 2026-12-08"]);
});

// Bugs: the coach works a load out from the estimated max although the plan has one; "I don't have a gym set up" to a lifter with
// a bar and plates in the profile; "the log has that set a week later", an error it finds in a record that only names the first day.
test("the plan's weight, the plates and a repeated best come with the record", async () => {
  const set = (day: string) => ({ id: day, exercise_id: "squat", weight: 100, reps: 6, rpe: 7, performed_at: `${day}T10:00:00Z` });
  const { run } = store({
    exercise: [exercise("squat", "quadriceps")],
    workout_set: [set("2026-11-12"), set("2026-11-19")],
    plan: [{ id: "p", name: "Base", active: true, training_days: [5], sessions: [{ id: "a", name: "A", exercises: [{ exerciseId: "squat", sets: [{ reps: 6, weight: 102.5, rir: 3 }, { reps: 6, weight: 102.5, rir: 3 }] }] }], blocks: null, cycle_start: null, updated_at: "2026-11-20T10:00:00Z" }],
  });
  const chat = run(false, "2026-11-25", ["squats today?"]);
  const [squat] = (await chat("get_prs", { exercise_id: "squat" })) as { next_in_plan: object; best_sets: string[] }[];
  assert.deepEqual(squat!.next_in_plan, { day: "Fri 27 Nov, in 2 days", session: "A", sets: "2 sets of 6 at 102.5 kg, RPE 7 (3 in reserve); each side 25, 15 and 1.25 kg" });
  assert.deepEqual(squat!.best_sets, ["100 kg x 6 at RPE 7 on Thu 12 Nov, again on Thu 19 Nov, 6 days ago (last week)"]);
  assert.match(((await chat("get_gym", {})) as { bar_and_plates: string }).bar_and_plates, /^20 kg bar, plates of 25, .*These are set up/);
  // An agent outside the app reads what it always did.
  const outside = run();
  assert.equal(await outside("get_gym", {}), null);
  const [plain] = (await outside("get_prs", { exercise_id: "squat" })) as { next_in_plan?: object; best_sets: string[] }[];
  assert.deepEqual([plain!.next_in_plan, plain!.best_sets], [undefined, ["100 kg x 6 at RPE 7 on 2026-11-12"]]);
});

// Bug: a coach that reads the plan in words writes a change from them: sessions without ids, warm-ups and blocks lost.
test("a change is written from the saved plan, not from the words about it", async () => {
  const { run, tables } = store({ exercise: [exercise("squat", "quadriceps")], plan: [{ id: "p", name: "Base", active: true, training_days: [1], sessions: [], blocks: null, cycle_start: null, updated_at: "2026-11-20T10:00:00Z" }] });
  const change = { summary: "Squats.", sessions: [{ id: "a", name: "A", exercises: [{ exerciseId: "squat", sets: [{ reps: 5 }] }] }] };
  const chat = run(false, "2026-11-25", ["swap my squats"]);
  await chat("get_plan", {});
  await assert.rejects(chat("propose_plan_change", change), /get_plan with template true/);
  await chat("get_plan", { template: true });
  await chat("propose_plan_change", change);
  assert.equal(tables.change_log!.length, 1);
});

// Bugs: a plan outside the guide's ranges is saved and nobody hears about it; the lifter's own wish can never be saved; or keep_plan
// saves an older version than the last one sent; or the reason the lifter reads leaves out what is off. Other providers have no keep_plan, so they must never be held up.
test("the planner's plan is held until it passes the count or is kept with a reason", async () => {
  const sets = (count: number) => Array.from({ length: count }, () => ({ reps: 5, rir: 2 }));
  const plan = (count: number) => ({ name: "Base", training_days: [1], session_minutes: 30, sessions: [{ id: "a", name: "A", exercises: [{ exerciseId: "squat", sets: sets(count) }] }] });
  const { run, tables } = store({ exercise: [exercise("squat", "quadriceps")] });
  const planner = run(true);

  await assert.rejects(planner("keep_plan", { reason: "they asked" }), /refused nothing/);
  await assert.rejects(planner("propose_plan", plan(3)), /Not saved.*quads: 3 sets a week.*Minutes: A 20/);
  await assert.rejects(planner("propose_plan", plan(6)), /A: 31 minutes, the lifter wants at most 30/);
  const reason = "Six quad sets, not 10 to 16, and nothing (0) else, in 31 minutes: one lift is all you want.";
  await assert.rejects(planner("keep_plan", { reason }), /does not give them this with its number: quads: 6 sets a week, [^;]*; glutes: 3 sets/);
  assert.equal(tables.change_log, undefined);
  const kept = (await planner("keep_plan", { reason })) as { status: string; stays_off: string[] };
  assert.equal(kept.status, "proposed");
  assert.ok(kept.stays_off.includes("chest: 0 sets a week, the guide wants 10 to 16"));
  const [saved] = tables.change_log as { after: { sessions: { exercises: { sets: unknown[] }[] }[] } }[];
  assert.equal(saved!.after.sessions[0]!.exercises[0]!.sets.length, 6);

  // A change is only held for what it makes worse.
  tables.plan = [{ id: "p", training_days: [1], sessions: plan(3).sessions }];
  const change = (count: number) => ({ summary: "Squat sets.", sessions: plan(count).sessions });
  await planner("propose_plan_change", change(4));
  await assert.rejects(planner("propose_plan_change", change(2)), /^Error: Not saved, off by the guide's count: quads: 2 sets a week, [^;]*; glutes: 1 sets a week, [^;]*; Back squat as a main lift: 2 sets a week[^;]*4 to 8\. Sets a week/);
  await run()("propose_plan_change", change(2));
  assert.equal(tables.change_log!.length, 3);
});

// Bugs: a new plan is proposed after Clear chat although chest tightness was reported; a full note list swallows the stop sign;
// or the lifter is never let go after a doctor cleared them.
test("a stop sign is kept with its date and blocks every proposal until it is cleared", async () => {
  const { run, tables } = store({
    exercise: [exercise("squat", "quadriceps")],
    coach_note: Array.from({ length: 50 }, (_, i) => ({ note: `fact ${i}`, created_at: "2026-11-01T10:00:00Z" })),
    plan: [{ id: "p", training_days: [1], sessions: [] }],
  });
  const change = { summary: "Squats.", sessions: [{ id: "a", name: "A", exercises: [{ exerciseId: "squat", sets: [{ reps: 5 }] }] }] };
  const coach = run(false, "2026-11-26");
  await assert.rejects(coach("save_note", { note: "likes dips" }), /too many notes/);
  await assert.rejects(coach("save_note", { note: "tight chest", health: "bad" }), /health must be/);
  await coach("save_note", { note: "tight chest on the stairs", health: "stop_sign" });
  assert.equal(tables.coach_note!.at(-1)!.note, "Stop sign (2026-11-26): tight chest on the stairs");

  const calls: [string, object][] = [["propose_plan_change", change], ["propose_plan", { name: "Base", training_days: [1], sessions: change.sessions }], ["keep_plan", { reason: "x" }], ["generate_plan", { days_per_week: 3 }]];
  for (const planner of [false, true]) for (const [name, args] of calls) await assert.rejects(run(planner)(name, { ...args }), /stop sign is not cleared: Stop sign \(2026-11-26\): tight chest/);
  assert.equal(tables.change_log, undefined);
  await coach("save_note", { note: "doctor said yes", health: "cleared" });
  await run()("propose_plan_change", change);
  assert.equal(tables.change_log!.length, 1);
});

// Bugs: "My knee clicks a bit" is remembered as "Left knee clicks sometimes"; the answer "Nothing" is kept without what it answers;
// or a topic of the model's own brings the invention back in front of the words.
test("a note keeps the lifter's words, with a listed topic or the stop sign's date in front", async () => {
  const { run, tables } = store({});
  const save = run(false, "2026-11-26", ["Nothing", "My knee clicks a bit when I squat, no pain"]);
  await assert.rejects(save("save_note", { note: "Left knee clicks sometimes" }), /not saved: the lifter did not write/);
  await assert.rejects(save("save_note", { note: "Nothing", topic: "Bad left knee" }), /topic must be/);
  await save("save_note", { note: "nothing.", topic: "Pain or conditions" });
  await save("save_note", { note: "my knee clicks a bit", health: "stop_sign" });
  assert.deepEqual(tables.coach_note!.map((n) => n.note), ["Pain or conditions: Nothing", "Stop sign (2026-11-26): My knee clicks a bit"]);
});

// Bug: the same "Cleared" note is saved again on a later, unrelated question, taken from an old message; or the next stop sign
// is cleared by the doctor's yes to the one before.
test("a clearance is saved once, while a stop sign is open and from the lifter's latest message", async () => {
  const { run, tables } = store({ coach_note: [{ note: "Stop sign (2026-11-20): tight chest", created_at: "2026-11-20T10:00:00Z" }] });
  const yes = "My doctor checked me and said I can train";
  const note = { note: yes, health: "cleared" };
  await assert.rejects(run(false, undefined, ["what do I put on the bar?", yes])("save_note", note), /only what the lifter says in their latest message/);
  const turn = run(false, undefined, [yes]);
  const both = await Promise.allSettled([turn("save_note", note), turn("save_note", note)]);
  assert.deepEqual(both.map((r) => r.status), ["fulfilled", "rejected"]);
  await assert.rejects(run(false, undefined, [yes])("save_note", note), /no stop sign is open/);
  assert.equal(tables.coach_note!.length, 2);
});

// Bugs: "Lower 1 is Monday" and "last Wednesday" for a Thursday, because the model works weekdays out itself; or code does it on
// the server's clock, so an evening in New York is already the next day. An agent outside the app keeps its plain dates.
test("dates and planned days carry their weekday by the lifter's clock", async () => {
  const bench = [{ exerciseId: "bench", sets: [{ reps: 5, weight: 60 }] }];
  const { run } = store({
    exercise: [exercise("bench", "chest")],
    workout_set: [{ id: "s", exercise_id: "bench", weight: 60, reps: 5, rpe: 8, performed_at: "2026-12-25T01:30:00Z" }],
    plan: [{ id: "p", name: "Base", active: true, training_days: [1, 2, 4], sessions: ["Upper", "Lower", "Full"].map((name) => ({ id: name, name, exercises: bench })), blocks: null, cycle_start: null, updated_at: "2026-12-20T10:00:00Z" }],
    workout: [{ id: "w", plan_id: "p", session_id: "Upper", name: "Upper", started_at: "2026-12-25T01:00:00Z", ended_at: "2026-12-25T02:00:00Z" }],
  });
  const at = () => new Date("2026-12-25T03:00:00Z");
  const ny = run(false, "2026-12-24", ["when do I train?"], "America/New_York", at);
  type History = { done: string[] }[];
  assert.deepEqual(((await ny("get_history", {})) as History)[0]!.done, ["Thu 24 Dec, today: 1 set of 5 at 60 kg, RPE 8"]);
  const said = (await ny("get_plan", {})) as { today: string; sessions: { day: string; session: string }[]; next_time: { day: string }[] };
  assert.equal(said.today, "Thu 24 Dec, today: today's session is done");
  assert.equal(said.next_time[0]!.day, "Mon 28 Dec, in 4 days (next week)");
  assert.deepEqual(said.sessions.map((s) => `${s.day}: ${s.session}`), ["Mon 28 Dec, in 4 days (next week): Lower", "Tue 29 Dec, in 5 days (next week): Full", "Thu 31 Dec, in 7 days (next week): Upper"]);
  // Bug: a plan of one day is set beside seven days of sets, and the coach says they are short of it.
  assert.equal(((await ny("weekly_volume", {})) as { groups: { plan_a_week: string }[] }).groups[0]!.plan_a_week, "3 a week, only since Thu 24 Dec, today");
  // The planner gets the plan as it is saved, and so does the coach that writes changes itself.
  for (const plan of [await ny("get_plan", {}, true), await ny("get_plan", { template: true })] as { trainingDays: string[]; coming: string[]; updatedAt: string; sessions: { id: string }[] }[]) {
    assert.deepEqual(plan.coming.slice(0, 2), ["Mon 28 Dec, in 4 days (next week): Lower", "Tue 29 Dec, in 5 days (next week): Full"]);
    assert.deepEqual([plan.trainingDays, plan.updatedAt, plan.sessions[0]!.id], [["1 Monday", "2 Tuesday", "4 Thursday"], "Sun 20 Dec, 4 days ago (last week)", "Upper"]);
  }

  const [set] = (await run(false, "2026-12-25", ["hi"], "Europe/Warsaw", at)("get_prs", {})) as { best_e1rm_set: string }[];
  assert.equal(set!.best_e1rm_set, "60 kg x 5 at RPE 8 on Fri 25 Dec, today");
  for (const zone of [undefined, "Mars/Base"]) assert.equal(((await run(false, "2026-12-24", ["hi"], zone, at)("get_history", {})) as History)[0]!.done[0], "Thu 24 Dec, today: 1 set of 5 at 60 kg, RPE 8");
  assert.equal(((await run(false, undefined, undefined, undefined, at)("get_history", {})) as { date: string }[])[0]!.date, "2026-12-25");
});
