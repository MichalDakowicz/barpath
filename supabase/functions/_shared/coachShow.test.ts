import assert from "node:assert/strict";
import { test } from "node:test";
import { coachTools } from "../coach/tools.ts";
import { CLAUDE_PLANNER_TOOLS, drawnBlock } from "./core.js";
import { mcpTools } from "../mcp/specs.ts";

type Row = Record<string, unknown>;
const now = () => new Date("2026-11-25T12:00:00Z");
const ago = (days: number) => new Date(now().getTime() - days * 86_400_000).toISOString();

const session = { id: "push", name: "Push", exercises: [{ exerciseId: "bench", sets: [{ reps: 5, weight: 92.5 }, { reps: 5, weight: 92.5 }] }] };
const library = [
  { id: "bench", name: "Bench press", short_name: "bench", accent: "blue", equipment: "barbell", primary_muscles: ["chest"], movement_pattern: null, is_compound: true },
];

/** The tables as the lifter's own rights show them, and what was asked of each. */
function lifter(over: Record<string, Row[]> = {}, said: string[] | undefined = ["how is my bench?"]) {
  const tables: Record<string, Row[]> = {
    exercise: library,
    workout_set: [60, 30, 2].map((d, i) => ({ id: `s${d}`, exercise_id: "bench", weight: 80 + i * 5, reps: 5, rpe: null, performed_at: ago(d) })),
    plan: [{ id: "plan-1", name: "Base", active: true, training_days: [1, 3], sessions: [session], blocks: null, cycle_start: null }],
    profile: [{ birth_year: 1990, experience: null }],
    ...over,
  };
  const db = {
    from(table: string) {
      let data = tables[table] ?? [];
      const query: Row = {
        eq: (key: string, value: unknown) => ((data = data.filter((r) => !(key in r) || r[key] === value)), query),
        in: (key: string, ids: unknown[]) => ((data = data.filter((r) => ids.includes(r[key]))), query),
        gte: (key: string, value: string) => ((data = data.filter((r) => String(r[key]) >= value)), query),
        then: (resolve: (r: unknown) => void) => resolve({ data, error: null }),
        maybeSingle: () => ({ then: (resolve: (r: unknown) => void) => resolve({ data: data[0] ?? null, error: null }), overrideTypes() { return this; } }),
      };
      for (const step of ["select", "order", "limit", "range", "not"]) query[step] = () => query;
      return query;
    },
  };
  const run = coachTools(db as unknown as Parameters<typeof coachTools>[0], now, undefined, false, said);
  return Object.assign((args: Row) => run("show", args) as Promise<{ block: Row & { text: string } }>, { run });
}

// Bug: the picture holds numbers the model sent along, not those of the lifter.
test("a picture is drawn from the lifter's data, whatever else the model sends", async () => {
  const show = lifter();
  const { block: trend } = await show({ component: "lift_trend", exercise_id: "bench", now: 200, points: [{ day: "2026-01-01", value: 200 }], name: "Lie" });
  assert.equal(trend.text, "Bench press: estimated max 105 kg, up 11.5 kg in 8 weeks.");
  const { block: day } = await show({ component: "session", exercises: [{ name: "Lie", sets: "9×9" }] });
  assert.equal(day.text, "Push: Bench press 2×5 @ 92.5 kg.");
  for (const b of [trend, day]) assert.ok(drawnBlock(b), "the app can draw it");
});

// Bug: a mistyped id ends the turn or draws an empty box instead of telling the model what there is.
test("an unknown component, exercise or session is refused in words the model can act on", async () => {
  const show = lifter();
  await assert.rejects(show({ component: "pie" }), /component must be lift_trend, bar_load, session or volume/);
  await assert.rejects(show({ component: "lift_trend", exercise_id: "bnech" }), /unknown exercise id bnech; find ids with search_exercises/);
  // Another lifter's session is in no plan these rights can read, so it is as unknown as a mistyped one.
  await assert.rejects(show({ component: "session", session_id: "someone-elses" }), /no such session in their active plan; it has Push$/);
  await assert.rejects(lifter({ plan: [] })({ component: "session" }), /no active plan/);
});

// Bugs: a made-up load is drawn; or one from the plan or a set is refused, and the picture never comes.
test("a loaded bar takes a weight of theirs only", async () => {
  await assert.rejects(lifter()({ component: "bar_load", exercise_id: "bench", weight: 120, reps: 5 }), /backs up 120 kg.*plan this week: 92.5 kg/);
  for (const weight of [92.5, 85]) assert.equal((await lifter()({ component: "bar_load", exercise_id: "bench", weight, reps: 5 })).block.weight, weight);
  const skipped = { workout_set: [{ id: "x", exercise_id: "bench", weight: 130, reps: 5, rpe: null, skipped: true, performed_at: ago(3) }] };
  await assert.rejects(lifter(skipped)({ component: "bar_load", exercise_id: "bench", weight: 130, reps: 5 }), /backs up 130/);
});

// Bugs: three calls side by side all get through because each looks before the others are done; or a call that was
// refused uses up one of the two.
test("two pictures a turn, also when the calls run side by side", async () => {
  const show = lifter();
  await assert.rejects(show({ component: "pie" }));
  const trend = () => show({ component: "lift_trend", exercise_id: "bench" });
  const done = await Promise.allSettled([trend(), trend(), trend()]);
  assert.deepEqual(done.map((d) => d.status), ["fulfilled", "fulfilled", "rejected"]);
  await assert.rejects(trend(), /2 pictures a turn at most/);
});

// Bug: a lifter with chest pain is told to see a doctor above a picture of a loaded bar.
test("no loads while a stop sign is open, and no max for someone who can be under 18", async () => {
  const ill = lifter({ coach_note: [{ note: "Stop sign (2026-11-20): chest pain", created_at: ago(5) }] });
  for (const args of [{ component: "bar_load", exercise_id: "bench", weight: 85, reps: 5 }, { component: "session" }]) await assert.rejects(ill(args), /stop sign is not cleared.*chest pain/);
  await ill({ component: "lift_trend", exercise_id: "bench" });
  await assert.rejects(lifter({ profile: [{ birth_year: 2009 }] })({ component: "bar_load", exercise_id: "bench", weight: 90, reps: 1 }), /under 18/);
});

// Bugs: the model reads the right data, answers in words and shows nothing, so the lifter never sees a picture; one it
// shows without being told to is of another number than the data has; or a read that failed counts.
test("an answer without a picture gets the one it is about, from the lifter's data", async () => {
  const { run } = lifter({}, ["how is my bench going, and do I do enough chest?"]);
  assert.deepEqual(await run.matching("Your estimated max is 105 kg."), [], "nothing was read yet");
  await assert.rejects(run("get_readiness", { day: "junk" }));
  await run("get_prs", { exercise_id: "bench" });
  await run("weekly_volume", { days: 14 });
  const blocks = await run.matching("Your estimated max is 105 kg.\n|||\nThat's 1 hard set in two weeks, so no.");
  assert.deepEqual(blocks.map((b) => b.text), ["Bench press: estimated max 105 kg, up 11.5 kg in 8 weeks.", "Hard sets a week, over the last 14 days: chest 0.5 (range 6 to 18). Nothing for back, shoulders, biceps, triceps, quads, hamstrings, glutes, calves, abs, traps and forearms."]);
  assert.deepEqual(await run.matching("Your estimated max is 105 kg."), [], "two a turn, whoever asks for them");
});

// Bugs: a lifter with chest pain is told to see a doctor above a chart or a loaded bar; or the check itself fails and
// takes the answer with it.
test("no picture is added while a stop sign is open or when the data cannot be read", async () => {
  const answer = "The plan has 92.5 kg for 2 x 5.";
  const ask = async (more: Record<string, Row[]>) => {
    const { run } = lifter(more, ["what do I put on the bar for bench?"]);
    await run("get_plan", {});
    return run;
  };
  assert.deepEqual((await (await ask({})).matching(answer)).map((b) => b.text), ["Bench press: 92.5 kg, 2 × 5 reps. On each side: 25, 10 and 1.25 kg."]);
  assert.deepEqual(await (await ask({ coach_note: [{ note: "Stop sign (2026-11-20): chest pain", created_at: ago(5) }] })).matching(answer), []);
  const broken = await ask({});
  assert.deepEqual(await Object.assign(broken).matching(null as unknown as string), []);
});

// Bugs: the plan has 92.5 kg for the next bench, and a load worked out from the estimated max is drawn; or a load for
// other reps they asked for is refused. Bug: the worked out load is drawn after all, because it was on the bar once.
test("the plan's weight goes on the bar before one from the estimated max", async () => {
  const load = { component: "bar_load", exercise_id: "bench", weight: 95, reps: 3, rir: 0 };
  await assert.rejects(lifter({}, ["what do I put on the bar for bench?"])(load), /backs up 95 kg.*plan this week: 92.5 kg/);
  assert.equal((await lifter({}, ["what do I put on the bar for a bench triple?"])(load)).block.weight, 95);

  const lifted = { component: "bar_load", exercise_id: "bench", weight: 90, reps: 5 };
  await assert.rejects(lifter({}, ["what do I put on the bar for bench?"])(lifted), /plan this week: 92.5 kg/);
  const show = lifter({}, ["what did I bench last time?"]);
  assert.equal((await show(lifted)).block.weight, 90);
  await show.run("calc_load", { e1rm: 105, reps: 5, bar_kg: 20 });
  await assert.rejects(show(lifted), /plan this week: 92.5 kg/);
});

// Bugs: the model shows the trend, so the sets it was also asked about never get their picture; or "are you sure?" gets one.
test("code adds the picture the model left out, and none to a doubt", async () => {
  const { run } = lifter({}, ["is my bench moving, and am I doing enough chest?"]);
  await run("get_prs", { exercise_id: "bench" });
  await run("weekly_volume", {});
  await run("show", { component: "lift_trend", exercise_id: "bench" });
  const added = await run.matching("Yes, your estimated max is 105 kg.\n|||\nBut **1** hard set in the last 7 days is too little.");
  assert.deepEqual(added.map((b) => (b as unknown as { component: string }).component), ["volume"]);

  const doubt = lifter({}, ["are you sure?"]);
  await assert.rejects(doubt({ component: "lift_trend", exercise_id: "bench" }), /without a picture/);
});

// Bug: the planner or an agent outside the app gets a tool whose picture nobody sees, and says it showed something.
test("only the coach in the app can show", async () => {
  for (const tools of [CLAUDE_PLANNER_TOOLS, mcpTools]) assert.ok(!tools.some((t: { name: string }) => t.name === "show"));
  const outside = coachTools({ from: () => assert.fail("nothing to read") } as unknown as Parameters<typeof coachTools>[0], now);
  await assert.rejects(outside("show", { component: "volume" }), /unknown tool show/);
});
