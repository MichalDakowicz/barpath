import assert from "node:assert/strict";
import { test } from "node:test";
import { coachTools } from "../coach/tools.ts";

const now = () => new Date("2026-11-25T01:00:00Z");
const local = "2026-11-24";

function client(rows: Record<string, Record<string, unknown>[]> = {}) {
  return {
    from(table: string) {
      let data = rows[table] ?? [];
      return {
        select() { return this; },
        eq(column: string, value: string) {
          data = data.filter((row) => row[column] === value);
          return this;
        },
        in(column: string, values: readonly unknown[]) {
          data = data.filter((row) => values.includes(row[column]));
          return this;
        },
        maybeSingle() { return Promise.resolve({ data: data[0] ?? null, error: null }); },
        then(resolve: (result: { data: unknown; error: null }) => void) { resolve({ data, error: null }); },
      };
    },
  } as unknown as Parameters<typeof coachTools>[0];
}

test("get_readiness uses the lifter's day, chosen source and check-in", async () => {
  const db = client({
    baseline: [{ kind: "sleep_min", metric_kind: "sleep_min", source: "watch", mean: 450, sd: 45, n: 9, window_end: "2026-11-23" }],
    metric_sample: [
      { day: local, kind: "sleep_min", source: "other-watch", value: 510 },
      { day: local, kind: "sleep_min", source: "watch", value: 340 },
      { day: "2026-11-25", kind: "sleep_min", source: "watch", value: 500 },
    ],
    checkin: [{ id: "c", day: local, stress: 4, fatigue: 3, sleep_h: null, soreness: {}, updated_at: "2026-11-24T08:00:00Z" }],
  });
  const expected = { score: 19, verdict: "lighter", reason: "slept 5h40, stress 4" };
  assert.partialDeepStrictEqual(await coachTools(db, now, local)("get_readiness", {}), expected);
  assert.partialDeepStrictEqual(await coachTools(db, now)("get_readiness", { day: local }), expected);
});

test("get_readiness returns null for no data and rejects an invalid day", async () => {
  const run = coachTools(client(), now);
  assert.equal(await run("get_readiness", {}), null);
  await assert.rejects(run("get_readiness", { day: "2026-02-31" }), /YYYY-MM-DD/);
});
