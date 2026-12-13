import { supabase } from "./supabase";

export const MAX_MCP_TOKENS = 5;

export type McpToken = { id: string; label: string; last4: string; created_at: string; last_used_at: string | null };

export class McpLimitError extends Error {}

export async function listMcpTokens(): Promise<McpToken[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from("mcp_token").select("id,label,last4,created_at,last_used_at").order("created_at");
  if (error) throw error;
  return data as McpToken[];
}

/** Returns the plaintext token; the server keeps only its hash, so this is the one chance to copy it. */
export async function createMcpToken(label: string): Promise<string> {
  if (!supabase) throw new Error("offline");
  const { data, error } = await supabase.rpc("create_mcp_token", { p_label: label });
  if (error) throw /limit/i.test(error.message) ? new McpLimitError() : error;
  return data as string;
}

export async function revokeMcpToken(id: string): Promise<void> {
  if (!supabase) throw new Error("offline");
  const { error } = await supabase.from("mcp_token").delete().eq("id", id);
  if (error) throw error;
}

export function mcpConnectorUrl(token: string): string {
  const base = (import.meta.env.VITE_SUPABASE_URL as string).replace(/\/$/, "");
  return `${base}/functions/v1/mcp?key=${encodeURIComponent(token)}`;
}

const dayFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const DAY = 86_400_000;

const SEP = " · "; // en spaces: the body font's normal space hugs the dot

/** `key …a1b2 · created 12 Dec · used 3 days ago` */
export function mcpTokenMeta(t: McpToken, now = Date.now()): string {
  const used = t.last_used_at ? agoText(now - Date.parse(t.last_used_at)) : "never used";
  return [`key …${t.last4}`, `created ${dayFmt.format(new Date(t.created_at))}`, used].join(SEP);
}

function agoText(ms: number): string {
  const days = Math.floor(ms / DAY);
  if (days < 1) return "used today";
  return `used ${days === 1 ? "yesterday" : `${days} days ago`}`;
}
