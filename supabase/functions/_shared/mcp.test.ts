import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { test } from "node:test";
import { CALC_TOOLS, READ_TOOLS } from "./core.js";
import { handleRpc, hashMcpToken, McpToolError, mintUserJwt, parseMcpToken } from "./mcp.ts";
import { planTools } from "../mcp/plans.ts";
import { mcpTools } from "../mcp/specs.ts";

const message = (method: string, params?: unknown) => ({ jsonrpc: "2.0", id: "barpath-test", method, params });
const unexpected = async () => assert.fail("unexpected tool call");
const content = (text: string) => [{ type: "text", text }];

test("initialize echoes supported protocol versions and falls back otherwise", async () => {
  for (const [requested, expected] of [
    ["2025-06-18", "2025-06-18"], ["2025-03-26", "2025-03-26"], ["2024-11-05", "2024-11-05"], ["1999-01-01", "2025-06-18"],
  ]) {
    const response = await handleRpc(message("initialize", { protocolVersion: requested }), mcpTools, unexpected);
    assert.equal(response.status, 200);
    const body = response.body as { jsonrpc: string; id: string; result: { protocolVersion: string; capabilities: object; serverInfo: { name: string; version: string }; instructions: string } };
    assert.equal(body.jsonrpc, "2.0");
    assert.equal(body.id, "barpath-test");
    assert.equal(body.result.protocolVersion, expected);
    assert.deepEqual(body.result.capabilities, { tools: {} });
    assert.equal(body.result.serverInfo.name, "barpath");
    assert.match(body.result.serverInfo.version, /^\d+\.\d+\.\d+$/);
    assert.ok(body.result.instructions.length <= 1200);
    // Bug: a renamed tool leaves the instructions sending agents to one that does not exist.
    const named = body.result.instructions.match(/\b[a-z]+(_[a-z]+)+\b/g) ?? [];
    assert.ok(named.includes("get_planning_guide"));
    for (const name of named) assert.ok(mcpTools.some((tool) => tool.name === name), name);
  }
});

test("notifications have no reply, ping succeeds, and unsupported methods and batches return RPC errors", async () => {
  assert.deepEqual(await handleRpc({ jsonrpc: "2.0", method: "notifications/initialized" }, mcpTools, unexpected), { status: 202, body: null });
  assert.deepEqual(await handleRpc(message("ping"), mcpTools, unexpected), { status: 200, body: { jsonrpc: "2.0", id: "barpath-test", result: {} } });
  assert.deepEqual(await handleRpc(message("unknown"), mcpTools, unexpected), {
    status: 200, body: { jsonrpc: "2.0", id: "barpath-test", error: { code: -32601, message: "Method not found" } },
  });
  assert.deepEqual(await handleRpc([message("ping")], mcpTools, unexpected), {
    status: 400, body: { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } },
  });
});

test("tools/list uses MCP schemas and exposes only the intended tools", async () => {
  const response = await handleRpc(message("tools/list"), mcpTools, unexpected);
  const { result } = response.body as { result: { tools: typeof mcpTools } };
  assert.deepEqual(result.tools.map((tool) => tool.name), [
    "get_planning_guide",
    ...[...READ_TOOLS, ...CALC_TOOLS].map((tool: { name: string }) => tool.name),
    "update_profile", "save_note", "list_plans", "get_plan_by_id", "save_plan", "set_active_plan", "generate_plan_draft",
  ]);
  for (const spec of [...READ_TOOLS, ...CALC_TOOLS]) {
    assert.deepEqual(result.tools.find((tool) => tool.name === spec.name), {
      name: spec.name, description: spec.description, inputSchema: spec.parameters, annotations: { readOnlyHint: true },
    });
  }
  // Bug: a guide that looks like a write makes the client ask the lifter for approval on every topic.
  assert.equal(result.tools.find((tool) => tool.name === "get_planning_guide")?.annotations.readOnlyHint, true);
  assert.equal(result.tools.find((tool) => tool.name === "save_plan")?.annotations.readOnlyHint, false);
});

test("tools/call serializes results and returns short, safe tool errors", async () => {
  const call = (name: string, args: unknown) => message("tools/call", { name, arguments: args });
  const result = async (request: unknown, run: Parameters<typeof handleRpc>[2]) => {
    const reply = await handleRpc(request, mcpTools, run);
    assert.equal(reply.status, 200);
    return (reply.body as { result: unknown }).result;
  };
  assert.deepEqual(await result(call("calc_load", { reps: 5 }), async (name, args) => {
    assert.equal(name, "calc_load");
    assert.deepEqual(args, { reps: 5 });
    return { weight: 85 };
  }), { content: content('{"weight":85}') });
  assert.deepEqual(await result(call("calc_load", {}), async () => { throw new McpToolError("The e1RM is required."); }), {
    content: content("The e1RM is required."), isError: true,
  });
  assert.deepEqual(await result(call("calc_load", {}), async () => { throw new Error("internal data"); }), {
    content: content("Could not run the tool."), isError: true,
  });
  assert.deepEqual(await result(call("generate_plan", {}), unexpected), { content: content("Unknown tool."), isError: true });
  assert.deepEqual(await result(call("calc_load", []), unexpected), { content: content("Tool arguments must be an object."), isError: true });
});

test("tokens are read from a single key query parameter or a bearer header on the MCP endpoint", () => {
  const token = `bp_${"a".repeat(43)}`;
  const header = `bp_${"Z".repeat(43)}`;
  const parse = (path: string, auth: string | null = null) => parseMcpToken(new URL(path, "https://example.test"), auth);
  assert.equal(parse(`/functions/v1/mcp?key=${token}`), token);
  assert.equal(parse(`/mcp/?key=${token}`, "Bearer gateway-key"), token);
  assert.equal(parse("/mcp", `bearer ${header}`), header);
  assert.equal(parse(`/mcp?key=${token}`, `Bearer ${header}`), header);
  assert.equal(parse(`/functions/v1/mcp/${token}`), null);
  assert.equal(parse(`/mcp/${token}/?key=${token}`, `Bearer ${header}`), null);
  assert.equal(parse(`/other?key=${token}`), null);
  assert.equal(parse(`/mcp?key=${token}&key=${header}`), null);
  assert.equal(parse("/mcp?key=invalid", "Bearer invalid"), null);
});

test("tokens are hashed as lowercase SHA-256", async () => {
  const token = `bp_${"a".repeat(43)}`;
  assert.equal(await hashMcpToken(token), createHash("sha256").update(token).digest("hex"));
});

test("the JWT has the authenticated user's claims and a verifiable five-minute HS256 signature", async () => {
  const sub = "cdc64a85-f2b9-4ad7-b2a6-e3a8b2fcd3b1";
  const secret = "test connector signing secret";
  const iat = 1_798_000_000;
  const [header, claims, signature] = (await mintUserJwt(sub, secret, iat * 1000 + 51)).split(".");
  const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  assert.deepEqual(decode(header), { alg: "HS256", typ: "JWT" });
  assert.deepEqual(decode(claims), { sub, role: "authenticated", aud: "authenticated", iat, exp: iat + 300 });
  assert.equal(signature, createHmac("sha256", secret).update(`${header}.${claims}`).digest("base64url"));
});

test("save_plan leaves omitted IDs for the RPC, keeps supplied IDs, and validates before applying", async () => {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const run = planTools({
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      return { data: { warnings: [] }, error: null };
    },
  } as unknown as Parameters<typeof planTools>[0]);
  const work = Array.from({ length: 6 }, () => ({ reps: 5 }));
  const input = {
    name: " Main plan ", training_days: [3, 1], activate: true,
    sessions: [{ name: "Day A", exercises: [{ exerciseId: "squat", sets: [{ reps: 10, kind: "warmup" }, ...work] }] }, { id: "day-b", name: "Day B", exercises: [] }],
  };
  await run("save_plan", input);
  assert.equal(calls[0]?.name, "apply_mcp_plan");
  const params = calls[0]?.args;
  assert.equal(params?.p_plan_id, null);
  assert.equal(params?.p_activate, true);
  const plan = params?.p_plan as typeof input;
  assert.equal(plan.name, "Main plan");
  assert.deepEqual(plan.training_days, [1, 3]);
  assert.equal("id" in plan.sessions[0], false);
  assert.equal(plan.sessions[1].id, "day-b");

  await assert.rejects(run("save_plan", { ...input, training_days: [1, 1] }), /distinct weekdays/);
  await assert.rejects(run("save_plan", { ...input, cycle_start: "2026-02-30" }), /ISO date/);
  const sessions = [{ name: "A", exercises: [{ exerciseId: "squat", sets: [...work, { reps: 5 }] }] }];
  await assert.rejects(run("save_plan", { ...input, sessions }), /up to 6 work sets/);
  assert.equal(calls.length, 1);
});

test("save_plan sends only an explicit boolean avoid override and surfaces the RPC error and warnings", async () => {
  const refused = "The lifter marked these exercises as avoid: squat, deadlift.";
  const result = { warnings: ["Included exercises marked avoid: squat, deadlift.", "Session 2 ('New day') received a new ID: new-id."] };
  const run = planTools({
    rpc: async (_name: string, args: { p_plan: { allow_avoided?: boolean } }) => (
      args.p_plan.allow_avoided === true ? { data: result, error: null } : { data: null, error: { code: "BP002", message: refused } }
    ),
  } as unknown as Parameters<typeof planTools>[0]);
  const input = { name: "Plan", training_days: [1], sessions: [{ name: "Day", exercises: [] }] };
  await assert.rejects(run("save_plan", input), { message: refused });
  await assert.rejects(run("save_plan", { ...input, allow_avoided: false }), { message: refused });
  await assert.rejects(run("save_plan", { ...input, allow_avoided: "true" }), /allow_avoided must be a boolean/);
  assert.deepEqual(await run("save_plan", { ...input, allow_avoided: true }), result);
});
