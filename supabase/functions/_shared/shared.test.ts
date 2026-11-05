import assert from "node:assert/strict";
import { test } from "node:test";
import { decryptKey, encryptKey, importSecret, rowId } from "./crypto.ts";
import { assertPublicUrl, isPrivateAddress, UnsafeUrl, type Resolver } from "./hosts.ts";

const secretB64 = (fill: number) => Buffer.alloc(32, fill).toString("base64");
const publicDns: Resolver = async () => ["142.250.74.10", "2a00:1450:4001:81b::200a"];

test("a key round-trips and is not stored in the clear", async () => {
  const secret = await importSecret(secretB64(7));
  const id = rowId("user-1", "gemini");
  const cipher = await encryptKey(secret, id, "AIzaSy-test-key-1234");
  assert.match(cipher, /^v1\.[\w-]+\.[\w-]+$/);
  assert.ok(!cipher.includes("AIzaSy"));
  assert.equal(await decryptKey(secret, id, cipher), "AIzaSy-test-key-1234");
});

test("each encryption uses a fresh IV", async () => {
  const secret = await importSecret(secretB64(7));
  const a = await encryptKey(secret, "u:p", "same");
  const b = await encryptKey(secret, "u:p", "same");
  assert.notEqual(a, b);
});

test("a ciphertext does not decrypt for another row, another secret, or after tampering", async () => {
  const secret = await importSecret(secretB64(7));
  const cipher = await encryptKey(secret, rowId("user-1", "gemini"), "k");
  await assert.rejects(decryptKey(secret, rowId("user-2", "gemini"), cipher));
  await assert.rejects(decryptKey(secret, rowId("user-1", "groq"), cipher));
  await assert.rejects(decryptKey(await importSecret(secretB64(8)), rowId("user-1", "gemini"), cipher));
  const [v, iv, ct] = cipher.split(".");
  const flipped = `${ct!.slice(0, -2)}${ct!.endsWith("AA") ? "BB" : "AA"}`;
  await assert.rejects(decryptKey(secret, rowId("user-1", "gemini"), `${v}.${iv}.${flipped}`));
  await assert.rejects(decryptKey(secret, rowId("user-1", "gemini"), "v2.a.b"));
});

test("the secret must be 32 bytes of base64", async () => {
  await assert.rejects(importSecret(undefined));
  await assert.rejects(importSecret(""));
  await assert.rejects(importSecret(Buffer.alloc(16).toString("base64")));
  await assert.rejects(importSecret("not base64 !!"));
  await importSecret(`${secretB64(1)}\n`);
});

test("private, loopback and reserved addresses are refused", () => {
  for (const ip of ["10.0.0.5", "127.0.0.1", "169.254.169.254", "172.16.0.1", "172.31.255.1", "192.168.100.6", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "::", "fd00::1", "fe80::1", "::ffff:10.0.0.1", "2001:db8::1", "2002:c0a8:101::1"]) {
    assert.ok(isPrivateAddress(ip), ip);
  }
  for (const ip of ["8.8.8.8", "142.250.74.10", "172.32.0.1", "100.128.0.1", "2a00:1450:4001:81b::200a", "2606:4700::1111"]) {
    assert.ok(!isPrivateAddress(ip), ip);
  }
});

test("only public https URLs are accepted, without a trailing slash", async () => {
  assert.equal(await assertPublicUrl("https://generativelanguage.googleapis.com/v1beta/openai/", publicDns), "https://generativelanguage.googleapis.com/v1beta/openai");
  assert.equal(await assertPublicUrl("https://openrouter.ai/api/v1", publicDns), "https://openrouter.ai/api/v1");
});

test("unsafe URLs are refused", async () => {
  const bad = [
    "http://api.openai.com/v1",
    "https://user:pw@api.openai.com/v1",
    "https://api.openai.com:8443/v1",
    "https://api.openai.com/v1?x=1",
    "https://api.openai.com/v1#x",
    "ftp://api.openai.com",
    "not a url",
    "https://localhost/v1",
    "https://sb-barpath-db/v1",
    "https://printer.local/v1",
    "https://nas.home/v1",
    "https://10.0.0.5/v1",
    "https://192.168.100.6/v1",
    "https://[::1]/v1",
    "https://0x7f.1/v1",
    "https://2130706433/v1",
  ];
  for (const url of bad) await assert.rejects(assertPublicUrl(url, publicDns), UnsafeUrl, url);
});

test("a name that resolves to a private address, or nowhere, is refused", async () => {
  await assert.rejects(assertPublicUrl("https://evil.example.com/v1", async () => ["8.8.8.8", "192.168.1.1"]), UnsafeUrl);
  await assert.rejects(assertPublicUrl("https://evil.example.com/v1", async () => ["::1"]), UnsafeUrl);
  await assert.rejects(assertPublicUrl("https://gone.example.com/v1", async () => []), UnsafeUrl);
});
