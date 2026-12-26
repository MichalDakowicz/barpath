import assert from "node:assert/strict";
import { test } from "node:test";
import { assertPublicUrl, UnsafeUrl } from "./hosts.ts";
import { chat, chatStream, listModels, LlmError, type Provider, type StreamEvent } from "./llm.ts";

const provider: Provider = { baseUrl: "https://llm.example.com/v1", key: "sk-secret-1234", model: "m1" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function sse(events: unknown[], split = 7): Response {
  const text = events.map((e) => `data: ${typeof e === "string" ? e : JSON.stringify(e)}\n\n`).join("");
  const enc = new TextEncoder();
  // Cut at arbitrary byte offsets, as the network does.
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (let i = 0; i < text.length; i += split) c.enqueue(enc.encode(text.slice(i, i + split)));
      c.close();
    },
  });
  return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
}

test("a request goes to /chat/completions with the key, model, tools and no redirects", async () => {
  let seen: { url: string; init: RequestInit } | undefined;
  const out = await chat(
    provider,
    { messages: [{ role: "user", content: "hi" }], tools: [{ name: "calc_e1rm", description: "d", parameters: { type: "object" } }], maxTokens: 50, temperature: 0.2 },
    async (url, init) => {
      seen = { url: String(url), init: init! };
      return json({ choices: [{ message: { content: "hello" }, finish_reason: "stop" }], usage: { prompt_tokens: 3, completion_tokens: 2 } });
    },
  );
  assert.equal(seen!.url, "https://llm.example.com/v1/chat/completions");
  assert.equal((seen!.init.headers as Record<string, string>).Authorization, "Bearer sk-secret-1234");
  assert.equal(seen!.init.redirect, "error");
  const body = JSON.parse(seen!.init.body as string);
  assert.deepEqual(body.tools, [{ type: "function", function: { name: "calc_e1rm", description: "d", parameters: { type: "object" } } }]);
  assert.equal(body.model, "m1");
  assert.equal(body.max_tokens, 50);
  assert.equal(body.stream, false);
  assert.deepEqual(out, { text: "hello", reasoning: "", toolCalls: [], finishReason: "stop", usage: { promptTokens: 3, completionTokens: 2 } });
});

test("tool calls are parsed; arguments that are not an object come back null", async () => {
  const out = await chat(provider, { messages: [] }, async () =>
    json({
      choices: [
        {
          message: {
            content: null,
            tool_calls: [
              { id: "a", type: "function", function: { name: "calc_e1rm", arguments: '{"weight":100,"reps":5}' } },
              { id: "b", type: "function", function: { name: "plate_math", arguments: "{oops" } },
              { id: "c", type: "function", function: { name: "get_profile", arguments: "" } },
            ],
          },
          finish_reason: "tool_calls",
        },
      ],
    }),
  );
  assert.equal(out.text, "");
  assert.deepEqual(out.toolCalls.map((c) => [c.id, c.name, c.arguments]), [["a", "calc_e1rm", { weight: 100, reps: 5 }], ["b", "plate_math", null], ["c", "get_profile", {}]]);
  assert.equal(out.toolCalls[1]!.rawArguments, "{oops");
});

test("a thinking model's reasoning is kept apart from its answer", async () => {
  const ollama = await chat(provider, { messages: [] }, async () => json({ choices: [{ message: { content: "ok", reasoning: "let me think" } }] }));
  const other = await chat(provider, { messages: [] }, async () => json({ choices: [{ message: { content: "ok", reasoning_content: "hm" } }] }));
  assert.deepEqual([ollama.text, ollama.reasoning, other.reasoning], ["ok", "let me think", "hm"]);
});

test("errors carry the status and a short message, never the key", async () => {
  await assert.rejects(
    chat(provider, { messages: [] }, async () => json({ error: { message: `Incorrect API key provided: sk-secret-1234. ${"x".repeat(500)}` } }, 401)),
    (e: unknown) => {
      assert.ok(e instanceof LlmError);
      assert.equal(e.status, 401);
      assert.ok(!e.detail.includes("sk-secret-1234"));
      assert.ok(e.detail.startsWith("Incorrect API key provided: [key]"));
      assert.ok(e.detail.length <= 200);
      assert.ok(!e.message.includes("sk-secret"));
      return true;
    },
  );
  await assert.rejects(chat(provider, { messages: [] }, async () => new Response("<html>bad gateway sk-secret-1234</html>", { status: 502 })), (e: unknown) => e instanceof LlmError && e.status === 502 && !e.detail.includes("sk-secret"));
  // Gemini wraps errors in an array
  await assert.rejects(chat(provider, { messages: [] }, async () => json([{ error: { message: "API key not valid" } }], 400)), (e: unknown) => e instanceof LlmError && e.detail === "API key not valid");
});

test("a stream yields text as it comes, then the whole result", async () => {
  const events: StreamEvent[] = [];
  for await (const e of chatStream(
    provider,
    { messages: [] },
    async () =>
      sse([
        { choices: [{ delta: { role: "assistant", content: "Hel" } }] },
        { choices: [{ delta: { reasoning: "think " } }] },
        { choices: [{ delta: { content: "lo" }, finish_reason: "stop" }] },
        { choices: [], usage: { prompt_tokens: 4, completion_tokens: 2 } },
        "[DONE]",
      ]),
  )) {
    events.push(e);
  }
  assert.deepEqual(events, [
    { type: "text", delta: "Hel" },
    { type: "reasoning", delta: "think " },
    { type: "text", delta: "lo" },
    { type: "done", result: { text: "Hello", reasoning: "think ", toolCalls: [], finishReason: "stop", usage: { promptTokens: 4, completionTokens: 2 } } },
  ]);
});

test("a streamed tool call is put together from its pieces, in order", async () => {
  let last: StreamEvent | undefined;
  for await (const e of chatStream(
    provider,
    { messages: [] },
    async () =>
      sse(
        [
          { choices: [{ delta: { tool_calls: [{ index: 1, id: "b", function: { name: "plate_math", arguments: '{"kg"' } }] } }] },
          { choices: [{ delta: { tool_calls: [{ index: 0, id: "a", function: { name: "calc_e1rm", arguments: '{"weight":' } }] } }] },
          { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: "100}" } }] } }] },
          { choices: [{ delta: { tool_calls: [{ index: 1, function: { arguments: ":60}" } }] }, finish_reason: "tool_calls" }] },
          "[DONE]",
        ],
        5,
      ),
  )) {
    last = e;
  }
  assert.equal(last?.type, "done");
  const done = last as Extract<StreamEvent, { type: "done" }>;
  assert.equal(done.result.finishReason, "tool_calls");
  assert.deepEqual(done.result.toolCalls.map((c) => [c.id, c.name, c.arguments]), [["a", "calc_e1rm", { weight: 100 }], ["b", "plate_math", { kg: 60 }]]);
});

test("a stream asks for usage, and fails with the provider's status and a redacted message", async () => {
  let body: Record<string, unknown> = {};
  for await (const _ of chatStream(provider, { messages: [] }, async (_u, init) => {
    body = JSON.parse(init!.body as string);
    return sse(["[DONE]"]);
  })) {
    // drain
  }
  assert.deepEqual([body.stream, body.stream_options], [true, { include_usage: true }]);

  const drain = async (f: () => Promise<Response>) => {
    for await (const _ of chatStream(provider, { messages: [] }, f)) {
      // drain
    }
  };
  await assert.rejects(drain(async () => json({ error: { message: "bad key sk-secret-1234" } }, 403)), (e: unknown) => e instanceof LlmError && e.status === 403 && e.detail === "bad key [key]");
  await assert.rejects(drain(async () => sse([{ error: { message: "quota for sk-secret-1234" } }])), (e: unknown) => e instanceof LlmError && e.detail === "quota for [key]");
});

test("operator-listed origins may be private http; everything else still may not", async () => {
  const noDns = async () => ["10.0.0.1"];
  const allowed = ["http://172.28.0.1:11435"];
  assert.equal(await assertPublicUrl("http://172.28.0.1:11435/v1/", noDns, allowed), "http://172.28.0.1:11435/v1");
  await assert.rejects(assertPublicUrl("http://172.28.0.1:11436/v1", noDns, allowed), UnsafeUrl);
  await assert.rejects(assertPublicUrl("http://172.28.0.1/v1", noDns, allowed), UnsafeUrl);
  await assert.rejects(assertPublicUrl("https://172.28.0.1:11435/v1", noDns, allowed), UnsafeUrl);
  await assert.rejects(assertPublicUrl("http://172.28.0.1:11435/v1", noDns, []), UnsafeUrl);
  await assert.rejects(assertPublicUrl("http://user:pw@172.28.0.1:11435/v1", noDns, allowed), UnsafeUrl);
  await assert.rejects(assertPublicUrl("http://172.28.0.1:11435/v1?x=1", noDns, allowed), UnsafeUrl);
});

test("parallel tool calls that all say index 0 (Gemini) stay separate", async () => {
  let last: StreamEvent | undefined;
  for await (const e of chatStream(
    provider,
    { messages: [] },
    async () =>
      sse([
        { choices: [{ delta: { tool_calls: [{ index: 0, id: "a", function: { name: "get_profile", arguments: "{}" } }] } }] },
        { choices: [{ delta: { tool_calls: [{ index: 0, id: "b", function: { name: "get_prs", arguments: "{}" } }, { index: 0, function: { name: "get_gym", arguments: "{}" } }] } }] },
        { choices: [{ delta: { tool_calls: [{ function: { name: "get_plan", arguments: "{}" } }] }, finish_reason: "tool_calls" }] },
        "[DONE]",
      ]),
  )) {
    last = e;
  }
  const done = last as Extract<StreamEvent, { type: "done" }>;
  assert.deepEqual(done.result.toolCalls.map((c) => [c.id, c.name]), [["a", "get_profile"], ["b", "get_prs"], ["call_2", "get_gym"], ["call_3", "get_plan"]]);
});

test("provider extras on a tool call (Gemini thought signatures) are kept, streamed or not", async () => {
  const extra = { google: { thought_signature: "sig-1" } };
  const call = { id: "a", function: { name: "get_plan", arguments: "{}" }, extra_content: extra };
  const out = await chat(provider, { messages: [] }, async () => json({ choices: [{ message: { content: null, tool_calls: [call] }, finish_reason: "tool_calls" }] }));
  assert.deepEqual(out.toolCalls[0]?.extra, extra);

  let last: StreamEvent | undefined;
  for await (const e of chatStream(provider, { messages: [] }, async () => sse([{ choices: [{ delta: { tool_calls: [{ index: 0, ...call }] } }] }, "[DONE]"]))) last = e;
  assert.deepEqual((last as Extract<StreamEvent, { type: "done" }>).result.toolCalls[0]?.extra, extra);
});

// Bug: OpenRouter passes Gemini's thought signatures as reasoning_details; a piece lost or merged wrongly
// makes the next step of a tool loop fail with a 400.
test("streamed reasoning details are put together as the model made them", async () => {
  const piece = (...reasoning_details: unknown[]) => ({ choices: [{ delta: { reasoning_details } }] });
  let last: StreamEvent | undefined;
  for await (const e of chatStream(provider, { messages: [] }, async () =>
    sse([
      piece({ type: "reasoning.text", text: "Look ", signature: null, index: 0 }),
      piece({ type: "reasoning.text", text: "up.", index: 0 }),
      piece({ type: "reasoning.text", text: "", signature: "sig-1", index: 0 }),
      piece({ type: "reasoning.text", text: "Next", index: 0 }, { type: "reasoning.encrypted", data: "aaa", id: "c1", index: 0 }),
      piece({ type: "reasoning.encrypted", data: "bbb", id: "c2", index: 0 }),
      "[DONE]",
    ]),
  ))
    last = e;
  assert.deepEqual((last as Extract<StreamEvent, { type: "done" }>).result.reasoningDetails, [
    { type: "reasoning.text", text: "Look up.", signature: "sig-1", index: 0 },
    { type: "reasoning.text", text: "Next", index: 0 },
    { type: "reasoning.encrypted", data: "aaa", id: "c1", index: 0 },
    { type: "reasoning.encrypted", data: "bbb", id: "c2", index: 0 },
  ]);
});

// Bug: Groq's spend limit is a 400 like any bad request, so it reads as a bad key.
test("Groq's blocked access over the spend limit counts as a payment problem", async () => {
  await assert.rejects(chat(provider, { messages: [] }, async () => json({ error: { message: "API access is blocked", code: "blocked_api_access" } }, 400)), (e: unknown) => e instanceof LlmError && e.status === 402);
});

// Bug: OpenRouter reports an error in the body of a 200: Test says "Works", and a used-up quota reads as a broken provider.
test("an error inside a 200 answer is an error, with the provider's status", async () => {
  const error = { code: 429, message: "Rate limit exceeded: free-models-per-day sk-secret-1234" };
  const is429 = (e: unknown) => e instanceof LlmError && e.status === 429 && e.detail === "Rate limit exceeded: free-models-per-day [key]";
  await assert.rejects(chat(provider, { messages: [] }, async () => json({ error })), is429);
  await assert.rejects(async () => {
    for await (const _ of chatStream(provider, { messages: [] }, async () => sse([{ error }]))) {
      // drain
    }
  }, is429);
});

test("the model list is asked with the key, without redirects, and bounded", async () => {
  const signal = AbortSignal.timeout(5000);
  let seen: { url: string; init: RequestInit } | undefined;
  const models = await listModels(provider, "custom", signal, async (url, init) => {
    seen = { url: String(url), init: init! };
    return json({ data: [{ id: "a" }] });
  });
  assert.deepEqual(models, [{ id: "a" }]);
  assert.equal(seen!.url, "https://llm.example.com/v1/models");
  assert.equal((seen!.init.headers as Record<string, string>).Authorization, "Bearer sk-secret-1234");
  assert.deepEqual([seen!.init.redirect, seen!.init.signal], ["error", signal]);

  // Bug: a server that never stops sending fills the worker's memory.
  let sent = 0;
  const endless = new ReadableStream<Uint8Array>({ pull: (c) => (sent++, c.enqueue(new Uint8Array(1024 * 1024).fill(32))) });
  await assert.rejects(listModels(provider, "custom", signal, async () => new Response(endless)), (e: unknown) => e instanceof LlmError && e.status === 502);
  assert.ok(sent < 10, `${sent} MB read`);
  // The same for the answer to Test.
  sent = 0;
  const answer = new ReadableStream<Uint8Array>({ pull: (c) => (sent++, c.enqueue(new Uint8Array(1024 * 1024).fill(32))) });
  await assert.rejects(chat(provider, { messages: [] }, async () => new Response(answer)), (e: unknown) => e instanceof LlmError && e.status === 502);
  assert.ok(sent < 10, `${sent} MB read`);
  await assert.rejects(listModels(provider, "custom", signal, async () => new Response("<html>hello</html>")), (e: unknown) => e instanceof LlmError && /not a list/.test(e.detail));
});
