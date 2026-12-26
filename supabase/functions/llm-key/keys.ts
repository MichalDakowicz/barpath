// What the function does with a key that is already stored: open it, ask its provider for the current
// models, change its model.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { capModels, CLAUDE_PROVIDER, MODEL_ID_MAX } from "../_shared/core.js";
import { decryptKey, rowId } from "../_shared/crypto.ts";
import { listModels, LlmError } from "../_shared/llm.ts";

type Db = Pick<SupabaseClient, "from">;
export type Outcome = { status: number; body: Record<string, unknown> };
const refuse = (status: number, error: string): Outcome => ({ status, body: { error } });

const LIST_MS = 20_000;

export const validModel = (model: unknown): model is string => typeof model === "string" && model.length >= 1 && model.length <= MODEL_ID_MAX;

/** The user's stored key for a provider, opened, or the answer to give instead. */
export async function openKey(db: Db, secret: CryptoKey, userId: string, provider: string): Promise<{ key: string; model: string; baseUrl: string } | Outcome> {
  const { data, error } = await db.from("llm_credential").select("base_url, model, key_cipher").eq("user_id", userId).eq("provider", provider).maybeSingle();
  if (error) return refuse(500, "server_error");
  if (!data) return refuse(404, "no_key");
  try {
    return { key: await decryptKey(secret, rowId(userId, provider), data.key_cipher), model: data.model, baseUrl: data.base_url };
  } catch {
    return refuse(500, "cannot_decrypt");
  }
}

/** Only the provider's status and its short, key-free message go back; never the body. */
export const refused = (e: unknown) => (e instanceof LlmError && e.status ? { ok: false, status: e.status, detail: e.detail } : { ok: false, status: 0 });

/** The provider's current models, asked with the stored key. */
export async function models(db: Db, secret: CryptoKey, userId: string, provider: string, checkUrl: (raw: string) => Promise<string>, fetchImpl: typeof fetch = fetch): Promise<Outcome> {
  if (provider === CLAUDE_PROVIDER) return refuse(400, "fixed_model");
  const saved = await openKey(db, secret, userId, provider);
  if ("status" in saved) return saved;
  let baseUrl: string;
  try {
    // Checked again: the name may point somewhere else than when the key was saved.
    baseUrl = await checkUrl(saved.baseUrl);
  } catch {
    return refuse(400, "bad_base_url");
  }
  try {
    const list = await listModels({ ...saved, baseUrl }, provider, AbortSignal.timeout(LIST_MS), fetchImpl);
    return { status: 200, body: { ok: true, ...capModels(list, saved.model) } };
  } catch (e) {
    return { status: 200, body: refused(e) };
  }
}

/** Changes only the model. `updated_at` stays, because the newest key answers when the lifter chose none. */
export async function setModel(db: Db, userId: string, provider: string, model: unknown): Promise<Outcome> {
  if (provider === CLAUDE_PROVIDER) return refuse(400, "fixed_model");
  if (!validModel(model)) return refuse(400, "bad_model");
  const { data, error } = await db.from("llm_credential").update({ model }).eq("user_id", userId).eq("provider", provider).select("provider");
  if (error) return refuse(500, "server_error");
  return data.length ? { status: 200, body: { ok: true } } : refuse(404, "no_key");
}
