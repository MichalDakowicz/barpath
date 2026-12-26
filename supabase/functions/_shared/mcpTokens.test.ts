import assert from "node:assert/strict";
import { test } from "node:test";
import { tokenCheck } from "../mcp/tokens.ts";

type Row = Record<string, unknown> & { token_hash: string };
type Answer = { data: Row[] | null; error: Error | null };
const row = (token_hash: string): Row => ({ id: `id-${token_hash}`, user_id: `user-${token_hash}`, last_used_at: null, token_hash, label: "x" });
const later = () => new Promise((resolve) => setTimeout(resolve, 1));

/** The `mcp_token` table: returns only the selected columns, and an error once the query is aborted. */
function table(answer: (hashes: string[]) => Promise<Answer>) {
  return {
    from: () => {
      let columns: string[] = [];
      let hashes: string[] = [];
      let signal: AbortSignal | undefined;
      const query = {
        select: (list: string) => ((columns = list.split(", ")), query),
        in: (_: string, values: string[]) => ((hashes = values), query),
        retry: () => query,
        overrideTypes: () => query,
        abortSignal: (s: AbortSignal) => ((signal = s), query),
        async then(resolve: (a: Answer) => void) {
          const aborted = new Promise<Answer>((done) => signal?.addEventListener("abort", () => done({ data: null, error: new Error("aborted") })));
          const { data, error } = await Promise.race([answer(hashes), aborted]);
          resolve({ error, data: data && data.map((r) => Object.fromEntries(columns.map((c) => [c, r[c]])) as Row) });
        },
      };
      return query;
    },
  } as unknown as Parameters<typeof tokenCheck>[0];
}
const found = async (hashes: string[]): Promise<Answer> => ({ data: hashes.filter((h) => h.startsWith("good")).reverse().map(row), error: null });
const user = (r: Awaited<ReturnType<ReturnType<typeof tokenCheck>>>) => (r.status === 200 ? r.row.user_id : r.status);

// Bugs: a query per bad token, so a flood swamps the database; or a mix-up in the batch that signs a
// request in as someone else.
test("a flood of bad tokens uses one query at a time and valid tokens still find their own row", async () => {
  let running = 0;
  let most = 0;
  let queries = 0;
  const check = tokenCheck(table(async (hashes) => {
    queries++;
    most = Math.max(most, ++running);
    assert.ok(hashes.length <= 100);
    await later();
    running--;
    return found(hashes);
  }));
  const flood = (name: string) => Array.from({ length: 500 }, (_, i) => check(`bad-${name}-${i}`));
  const before = flood("1");
  const good = [check("good-a"), check("good-b")];
  const after = flood("2");

  assert.deepEqual((await Promise.all(good)).map(user), ["user-good-a", "user-good-b"]);
  assert.ok((await Promise.all([...before, ...after])).every((r) => r.status !== 200));
  assert.equal(most, 1);
  assert.ok(queries <= 12, `${queries} queries`);
});

// Bugs: bad tokens never get a 429; the limit comes before the lookup and locks out a valid token from the
// same address; the 429 never ends.
test("after 30 bad tokens in a minute the next ones wait, while a valid token gets through", async () => {
  let now = Date.parse("2026-11-25T12:00:45Z");
  const check = tokenCheck(table(found), () => now);
  for (let i = 0; i < 30; i++) assert.deepEqual(await check("bad"), { status: 401 });
  assert.deepEqual(await check("bad"), { status: 429, retryAfter: 15 });
  assert.equal(user(await check("good")), "user-good");
  now += 15_000;
  assert.deepEqual(await check("bad"), { status: 401 });
});

// Bug: joining the query already on its way, so a token revoked a moment ago is still accepted.
test("a request never gets an answer from a query that started before it", async () => {
  let revoked = false;
  const check = tokenCheck(table(async (hashes) => {
    const answer = revoked ? { data: [], error: null } : await found(hashes);
    await later();
    return answer;
  }));
  const early = check("good");
  await Promise.resolve();
  revoked = true;
  const late = check("good");
  assert.deepEqual([user(await early), user(await late)], ["user-good", 401]);
});

// Bug: one stuck or failed query holds the only lane, and every connector hangs until the worker is replaced.
test("a hung or failed query fails its own callers, not as bad tokens, and the next one gets through", { timeout: 2_000 }, async () => {
  const answers = [() => new Promise<Answer>(() => {}), async () => ({ data: null, error: new Error("database is down") })];
  const check = tokenCheck(table((hashes) => answers.shift()?.() ?? found(hashes)), undefined, 20);
  const hung = assert.rejects(check("good"), /aborted/);
  const failed = assert.rejects(check("good"), /down/);
  await Promise.all([hung, failed]);
  assert.equal(user(await check("good")), "user-good");
});
