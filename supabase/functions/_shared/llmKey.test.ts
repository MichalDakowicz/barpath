import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { models, setModel } from "../llm-key/keys.ts";
import { encryptKey, importSecret, rowId } from "./crypto.ts";
import { assertPublicUrl } from "./hosts.ts";

const KEY = "fake-key-of-lifter-a";
const secret = await importSecret(Buffer.alloc(32, 7).toString("base64"));
type Row = Record<string, unknown>;
let rows: Row[];

/** The `llm_credential` table: applies every filter it is given, so a forgotten one shows. */
const db = {
  from() {
    let patch: Row | undefined;
    const filters: [string, unknown][] = [];
    const run = () => {
      const hits = rows.filter((r) => filters.every(([c, v]) => r[c] === v));
      if (patch) hits.forEach((r) => Object.assign(r, patch));
      return hits;
    };
    const query = {
      select: () => query,
      update: (p: Row) => ((patch = p), query),
      eq: (c: string, v: unknown) => (filters.push([c, v]), query),
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      then: (resolve: (a: unknown) => void) => resolve({ data: run(), error: null }),
    };
    return query;
  },
} as unknown as Parameters<typeof models>[0];

const row = async (user_id: string, provider: string, base_url: string, key: string) => ({ user_id, provider, base_url, model: "old", key_cipher: await encryptKey(secret, rowId(user_id, provider), key), updated_at: "2026-12-01" });
const dns = async (host: string) => [host === "inside.example.com" ? "192.168.1.5" : "8.8.8.8"];
const checkUrl = (raw: string) => assertPublicUrl(raw, dns);
const answer = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
const never = (async () => assert.fail("no request may leave")) as typeof fetch;
const list = (user: string, provider: string, f: typeof fetch) => models(db, secret, user, provider, checkUrl, f);

beforeEach(async () => {
  rows = [await row("a", "groq", "https://api.groq.com/openai/v1", KEY), await row("b", "gemini", "https://g.example.com/v1", "fake-key-of-lifter-b"), await row("a", "custom", "https://inside.example.com/v1", KEY), await row("a", "anthropic", "https://api.anthropic.com", KEY)];
});

test("models: the stored key asks its own provider, and gets the parsed list", async () => {
  let asked: unknown[] = [];
  const f = (async (url: string, init: RequestInit) => {
    asked = [url, (init.headers as Record<string, string>).Authorization];
    return new Response(JSON.stringify({ data: [{ id: "new-model" }, { id: "whisper-9" }] }));
  }) as typeof fetch;
  assert.deepEqual(await list("a", "groq", f), { status: 200, body: { ok: true, models: [{ id: "new-model" }] } });
  assert.deepEqual(asked, ["https://api.groq.com/openai/v1/models", `Bearer ${KEY}`]);
});

// Bug: thousands of ids reach the phone, or the cut loses the model in use.
test("models: a very long list is cut, without losing the model in use", async () => {
  const data = [...Array.from({ length: 5000 }, (_, i) => ({ id: `m${i}` })), { id: "old" }];
  const { body } = await list("a", "groq", answer({ data }));
  assert.equal((body.models as { id: string }[]).length, 1000);
  assert.equal(body.cut, true);
  assert.ok((body.models as { id: string }[]).some((m) => m.id === "old"));
});

// Bug: the provider quotes the key in its refusal and the app shows it.
test("models: a refusal carries the provider's status and words, never the key", async () => {
  const out = await list("a", "groq", answer({ error: { message: `Invalid API Key ${KEY}` } }, 401));
  assert.deepEqual(out, { status: 200, body: { ok: false, status: 401, detail: "Invalid API Key [key]" } });
  const crash = (async () => Promise.reject(new TypeError(`cannot send ${KEY}`))) as typeof fetch;
  assert.deepEqual(await list("a", "groq", crash), { status: 200, body: { ok: false, status: 0 } });
});

// Bug: a host that passed the check at save time and points into the home network now is asked with the key.
test("models: a private address is refused before anything is sent", async () => {
  assert.deepEqual(await list("a", "custom", never), { status: 400, body: { error: "bad_base_url" } });
});

test("models and set_model: someone else's key counts as missing", async () => {
  assert.deepEqual(await list("a", "gemini", never), { status: 404, body: { error: "no_key" } });
  assert.deepEqual(await setModel(db, "a", "gemini", "x"), { status: 404, body: { error: "no_key" } });
  assert.deepEqual(await setModel(db, "nobody", "groq", "x"), { status: 404, body: { error: "no_key" } });
  assert.ok(rows.every((r) => r.model === "old"));
});

// Bug: updated_at moves, and the coach silently switches to this provider for a lifter who never chose one.
test("set_model: changes the model of that one key and nothing else", async () => {
  const before = structuredClone(rows);
  assert.deepEqual(await setModel(db, "a", "groq", "openai/gpt-oss-120b"), { status: 200, body: { ok: true } });
  assert.deepEqual(rows, before.map((r) => (r.user_id === "a" && r.provider === "groq" ? { ...r, model: "openai/gpt-oss-120b" } : r)));
  for (const bad of [undefined, 5, "", "x".repeat(101)]) assert.deepEqual(await setModel(db, "a", "groq", bad), { status: 400, body: { error: "bad_model" } });
});

test("Claude's models are fixed: no list, no change", async () => {
  assert.deepEqual(await list("a", "anthropic", never), { status: 400, body: { error: "fixed_model" } });
  assert.deepEqual(await setModel(db, "a", "anthropic", "claude-opus"), { status: 400, body: { error: "fixed_model" } });
  assert.ok(rows.every((r) => r.model === "old"));
});
