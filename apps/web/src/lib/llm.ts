import { FunctionsHttpError } from "@supabase/supabase-js";
import type { LlmKeyInfo, LlmTestResult } from "@barpath/core";
import { supabase } from "./supabase";

// The key goes to the llm-key Edge Function once and is never read back: the list below holds
// only the provider, model and last 4 characters.

/** A failed call: `code` is the server's error code when it sent one. */
export class LlmCallError extends Error {
  readonly code: string | undefined;

  constructor(code?: string) {
    super(code ?? "llm call failed");
    this.code = code;
  }
}

async function invoke<T>(body: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new LlmCallError("not_signed_in");
  const { data, error } = await supabase.functions.invoke("llm-key", { body });
  if (!error) return data as T;
  let code: string | undefined;
  if (error instanceof FunctionsHttpError) {
    try {
      code = ((await error.context.json()) as { error?: string }).error;
    } catch {
      // not JSON: no code
    }
  }
  throw new LlmCallError(code);
}

export async function listLlmKeys(): Promise<LlmKeyInfo[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("my_llm_keys");
  if (error) throw new LlmCallError();
  return (data ?? []) as LlmKeyInfo[];
}

export async function saveLlmKey(f: { provider: string; baseUrl: string; model: string; key: string }): Promise<void> {
  await invoke({ action: "save", provider: f.provider, base_url: f.baseUrl, model: f.model.trim(), key: f.key.trim() });
}

export const testLlmKey = (provider: string) => invoke<LlmTestResult>({ action: "test", provider });

export async function removeLlmKey(provider: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.rpc("delete_llm_key", { p_provider: provider });
  if (error) throw new LlmCallError();
}
