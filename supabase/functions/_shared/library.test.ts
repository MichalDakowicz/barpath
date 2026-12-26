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
      for (const step of ["select", "order", "limit", "gte", "eq", "in", "overrideTypes"]) query[step] = () => query;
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
