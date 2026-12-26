import { parseClaudeUsage, type ClaudeUsage } from "./claudeUsage";
import type { LlmKeyInfo, LlmTestResult } from "./llm";
import type { LlmModelsResult } from "./llmModels";

/** The slice of a Supabase client these calls use, so core does not depend on the library. */
export interface LlmBackend {
  functions: { invoke(name: string, options: { body: Record<string, unknown> }): Promise<{ data: unknown; error: unknown }> };
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>;
}

/** A failed call; `code` is the server's error code when it sent one (see `llmErrorMessage`). */
export class LlmCallError extends Error {
  readonly code: string | undefined;

  constructor(code?: string) {
    super(code ?? "llm call failed");
    this.code = code;
  }
}

async function codeOf(error: unknown): Promise<string | undefined> {
  const response = (error as { context?: { json?: () => Promise<unknown> } } | null)?.context;
  try {
    const body = (await response?.json?.()) as { error?: unknown } | undefined;
    return typeof body?.error === "string" ? body.error : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Calls for a user's own AI key. The key goes to the `llm-key` Edge Function once and is never
 * read back: the list holds only the provider, model and last 4 characters.
 */
export function createLlmClient(backend: LlmBackend | null) {
  async function invoke<T>(body: Record<string, unknown>): Promise<T> {
    if (!backend) throw new LlmCallError("not_signed_in");
    const { data, error } = await backend.functions.invoke("llm-key", { body });
    if (error) throw new LlmCallError(await codeOf(error));
    return data as T;
  }

  return {
    async list(): Promise<LlmKeyInfo[]> {
      if (!backend) return [];
      const { data, error } = await backend.rpc("my_llm_keys");
      if (error) throw new LlmCallError();
      return (data ?? []) as LlmKeyInfo[];
    },

    async save(f: { provider: string; baseUrl: string; model: string; key: string }): Promise<void> {
      await invoke({ action: "save", provider: f.provider, base_url: f.baseUrl, model: f.model.trim(), key: f.key.trim() });
    },

    /** This month's Claude cost and limit. Null when there is nothing to show: the server has no usage function yet. */
    async usage(): Promise<ClaudeUsage | null> {
      if (!backend) return null;
      const { data, error } = await backend.rpc("my_llm_usage");
      // PostgREST's code for a function it does not know.
      if ((error as { code?: unknown } | null)?.code === "PGRST202") return null;
      if (error) throw new LlmCallError();
      return parseClaudeUsage(data);
    },

    async setLimit(usd: number): Promise<void> {
      if (!backend) throw new LlmCallError("not_signed_in");
      const { error } = await backend.rpc("set_llm_limit", { p_monthly_usd: usd });
      if (error) throw new LlmCallError();
    },

    test: (provider: string) => invoke<LlmTestResult>({ action: "test", provider }),

    /** The provider's current models, asked with the saved key. */
    models: (provider: string) => invoke<LlmModelsResult>({ action: "models", provider }),

    /** Changes the model of a saved key; the key stays. */
    async setModel(provider: string, model: string): Promise<void> {
      await invoke({ action: "set_model", provider, model: model.trim() });
    },

    async remove(provider: string): Promise<void> {
      if (!backend) return;
      const { error } = await backend.rpc("delete_llm_key", { p_provider: provider });
      if (error) throw new LlmCallError();
    },
  };
}
