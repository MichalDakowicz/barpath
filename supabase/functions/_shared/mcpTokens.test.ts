import assert from "node:assert/strict";
import { test } from "node:test";
import { badTokenLimit, tokenFinder } from "../mcp/tokens.ts";

const later = () => new Promise((resolve) => setTimeout(resolve, 1));

// Bugs: a query per bad token, so a flood swamps the database; or a limit that refuses the valid token
// sharing the flood's address; or a mix-up in the batch that signs a request in as someone else.
test("a flood of bad tokens uses one query at a time and valid tokens still find their own row", async () => {
  const valid = new Map([["good-a", "user-a"], ["good-b", "user-b"]]);
  let running = 0;
  let most = 0;
  let queries = 0;
  const find = tokenFinder(async (hashes) => {
    queries++;
    most = Math.max(most, ++running);
    assert.ok(hashes.length <= 100);
    await later();
    running--;
    // The database answers in its own order.
    return hashes.filter((h) => valid.has(h)).reverse().map((token_hash) => ({ token_hash, user: valid.get(token_hash) }));
  });
  const flood = (name: string) => Array.from({ length: 500 }, (_, i) => find(`bad-${name}-${i}`));
  const before = flood("1");
  const good = [find("good-a"), find("good-b")];
  const after = flood("2");

  assert.deepEqual((await Promise.all(good)).map((row) => row?.user), ["user-a", "user-b"]);
  assert.ok((await Promise.all([...before, ...after])).every((row) => row === undefined));
  assert.equal(most, 1);
  assert.ok(queries <= 12, `${queries} queries`);
});

// Bug: joining the query already on its way, so a token revoked a moment ago is still accepted.
test("a request never gets an answer from a query that started before it", async () => {
  let revoked = false;
  const find = tokenFinder(async ([token_hash]) => {
    const rows = revoked ? [] : [{ token_hash: token_hash! }];
    await later();
    return rows;
  });
  const first = find("t");
  revoked = true;
  assert.deepEqual([await first, await find("t")], [{ token_hash: "t" }, undefined]);

  revoked = false;
  const early = find("t");
  await Promise.resolve();
  revoked = true;
  const late = find("t");
  assert.deepEqual([await early, await late], [{ token_hash: "t" }, undefined]);
});

// Bug: one database error leaves the queue stuck, and every connector hangs until the worker is replaced.
test("a failed query fails the requests that waited for it and no later ones", async () => {
  let down = true;
  const find = tokenFinder(async ([token_hash]) => {
    await later();
    if (down) throw new Error("database is down");
    return [{ token_hash: token_hash! }];
  });
  await assert.rejects(find("t"), /down/);
  down = false;
  assert.deepEqual(await find("t"), { token_hash: "t" });
});

// Bug: bad tokens never get a 429, or the first burst keeps every later bad token at 429 for good.
test("bad tokens are told to wait after 30 in a minute, until the next minute", () => {
  let now = Date.parse("2026-11-25T12:00:45Z");
  const bad = badTokenLimit(() => now);
  assert.deepEqual(Array.from({ length: 31 }, bad), [...Array(30).fill(0), 15]);
  now += 15_000;
  assert.equal(bad(), 0);
});
