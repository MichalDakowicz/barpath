export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint: boolean };
}

export type RunTool = (name: string, args: Record<string, unknown>) => Promise<unknown>;

export class McpToolError extends Error {}

const VERSION = "2025-06-18";
const VERSIONS = new Set([VERSION, "2025-03-26", "2024-11-05"]);
const INSTRUCTIONS = "Barpath tracks strength training, records, gyms, and training plans. Before writing, read get_profile, get_gym, get_prs, and list_plans. Use search_exercises to check exercise IDs and preferences. Use exercises marked avoid only if the lifter explicitly asks. Get loads from calc tools, and leave weights blank if you lack the data to calculate them. Never guess a load. Use ISO weekdays (1 = Monday, 7 = Sunday). Set kinds are normal, warmup, cooldown, failure, and drop. Explain the changes to the lifter and get their approval before calling save_plan or set_active_plan. save_plan takes the full session list. Keep existing session IDs on edits.";

type Id = string | number | null;

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const rpcResult = (id: Id, result: unknown) => ({ jsonrpc: "2.0", id, result });
export const rpcError = (id: Id, code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });

export const rpcId = (body: unknown): Id => isObject(body) && (typeof body.id === "string" || typeof body.id === "number") ? body.id : null;

export function toMcpTool(spec: { name: string; description: string; parameters: Record<string, unknown> }, readOnly: boolean): McpTool {
  return { name: spec.name, description: spec.description, inputSchema: spec.parameters, annotations: { readOnlyHint: readOnly } };
}

async function callTool(params: unknown, tools: readonly McpTool[], run: RunTool) {
  const content = (text: string) => [{ type: "text" as const, text }];
  const error = (text: string) => ({ content: content(text), isError: true });
  if (!isObject(params) || typeof params.name !== "string") return error("A tool name is required.");
  const args = params.arguments === undefined ? {} : params.arguments;
  if (!isObject(args)) return error("Tool arguments must be an object.");
  if (!tools.some((tool) => tool.name === params.name)) return error("Unknown tool.");

  try {
    return { content: content(JSON.stringify((await run(params.name, args)) ?? null)) };
  } catch (e) {
    return error(e instanceof McpToolError ? e.message : "Could not run the tool.");
  }
}

export async function handleRpc(body: unknown, tools: readonly McpTool[], run: RunTool, protocolVersion?: string | null): Promise<{ status: number; body: object | null }> {
  const id = rpcId(body);
  if (!isObject(body) || body.jsonrpc !== "2.0" || typeof body.method !== "string" || (("id" in body) && id === null)) {
    return { status: 400, body: rpcError(null, -32600, "Invalid Request") };
  }
  if (body.method !== "initialize" && protocolVersion && !VERSIONS.has(protocolVersion)) {
    return { status: 400, body: rpcError(id, -32600, "Unsupported MCP protocol version") };
  }
  if (body.method.startsWith("notifications/") || id === null) return { status: 202, body: null };
  const reply = (result: unknown) => ({ status: 200, body: rpcResult(id, result) });

  switch (body.method) {
    case "initialize": {
      const requested = isObject(body.params) ? body.params.protocolVersion : undefined;
      return reply({
        protocolVersion: typeof requested === "string" && VERSIONS.has(requested) ? requested : VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: "barpath", version: "1.0.0" },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools });
    case "tools/call":
      return reply(await callTool(body.params, tools, run));
    default:
      return { status: 200, body: rpcError(id, -32601, "Method not found") };
  }
}

const TOKEN = /^bp_[A-Za-z0-9_-]{43}$/;

export function parseMcpToken(url: URL, authorization: string | null): string | null {
  if (!/\/mcp\/?$/.test(url.pathname)) return null;
  const bearer = authorization?.match(/^Bearer +([^\s]+)$/i)?.[1];
  if (bearer && TOKEN.test(bearer)) return bearer;
  const keys = url.searchParams.getAll("key");
  return keys.length === 1 && TOKEN.test(keys[0]) ? keys[0] : null;
}

const utf8 = new TextEncoder();
const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function hashMcpToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", utf8.encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function mintUserJwt(userId: string, secret: string, now = Date.now(), seconds = 300): Promise<string> {
  const iat = Math.floor(now / 1000);
  const header = { alg: "HS256", typ: "JWT" };
  const claims = { sub: userId, role: "authenticated", aud: "authenticated", iat, exp: iat + seconds };
  const signingInput = [header, claims].map((value) => base64url(utf8.encode(JSON.stringify(value)))).join(".");
  const key = await crypto.subtle.importKey("raw", utf8.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, utf8.encode(signingInput));
  return `${signingInput}.${base64url(new Uint8Array(signature))}`;
}
