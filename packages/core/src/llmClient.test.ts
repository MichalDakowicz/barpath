import { describe, expect, it, vi } from "vitest";
import { createLlmClient, LlmCallError, type LlmBackend } from "./llmClient";

function backend(over: Partial<{ invoke: LlmBackend["functions"]["invoke"]; rpc: LlmBackend["rpc"] }> = {}) {
  const invoke = vi.fn(over.invoke ?? (async () => ({ data: { ok: true, last4: "1234" }, error: null })));
  const rpc = vi.fn(over.rpc ?? (async () => ({ data: [], error: null })));
  return { invoke, rpc, backend: { functions: { invoke }, rpc } as LlmBackend };
}

describe("llm client", () => {
  it("sends the key once, trimmed, to the llm-key function", async () => {
    const b = backend();
    await createLlmClient(b.backend).save({ provider: "gemini", baseUrl: "https://x.example/v1", model: " m ", key: "  secret-key-1  " });
    expect(b.invoke).toHaveBeenCalledWith("llm-key", { body: { action: "save", provider: "gemini", base_url: "https://x.example/v1", model: "m", key: "secret-key-1" } });
  });

  // Bug: a pasted id keeps its line break, so the provider never knows the model.
  it("changes the model without sending a key, trimmed", async () => {
    const b = backend();
    await createLlmClient(b.backend).setModel("groq", " openai/gpt-oss-120b\n");
    expect(b.invoke).toHaveBeenCalledWith("llm-key", { body: { action: "set_model", provider: "groq", model: "openai/gpt-oss-120b" } });
  });

  it("lists keys through my_llm_keys and removes through delete_llm_key", async () => {
    const info = [{ provider: "groq", base_url: "https://a.b", model: "m", key_last4: "0000", updated_at: "2026-11-05T00:00:00Z" }];
    const b = backend({ rpc: async () => ({ data: info, error: null }) });
    const client = createLlmClient(b.backend);
    expect(await client.list()).toEqual(info);
    await client.remove("groq");
    expect(b.rpc).toHaveBeenCalledWith("my_llm_keys");
    expect(b.rpc).toHaveBeenCalledWith("delete_llm_key", { p_provider: "groq" });
  });

  it("hides the cost when the server has no usage function, but reports any other failure", async () => {
    const failing = (code: string) => createLlmClient(backend({ rpc: async () => ({ data: null, error: { code } }) }).backend);
    expect(await failing("PGRST202").usage()).toBeNull();
    await expect(failing("57014").usage()).rejects.toBeInstanceOf(LlmCallError);
  });

  it("returns the test result as is", async () => {
    const b = backend({ invoke: async () => ({ data: { ok: false, status: 401 }, error: null }) });
    expect(await createLlmClient(b.backend).test("groq")).toEqual({ ok: false, status: 401 });
  });

  it("reads the server's error code from a failed call", async () => {
    const failing = { context: { json: async () => ({ error: "bad_base_url", reason: "private address" }) } };
    const b = backend({ invoke: async () => ({ data: null, error: failing }) });
    await expect(createLlmClient(b.backend).test("x")).rejects.toMatchObject({ code: "bad_base_url" });
  });

  it("has no code when the failure carries none", async () => {
    for (const error of [new Error("network"), { context: { json: async () => ({}) } }, { context: { json: async () => Promise.reject(new Error("not json")) } }]) {
      const b = backend({ invoke: async () => ({ data: null, error }) });
      const err = await createLlmClient(b.backend).test("x").catch((e) => e);
      expect(err).toBeInstanceOf(LlmCallError);
      expect(err.code).toBeUndefined();
    }
    const b = backend({ rpc: async () => ({ data: null, error: { message: "boom" } }) });
    await expect(createLlmClient(b.backend).list()).rejects.toBeInstanceOf(LlmCallError);
    await expect(createLlmClient(b.backend).remove("x")).rejects.toBeInstanceOf(LlmCallError);
  });

  it("without a backend: no keys, nothing to remove, and saving says to sign in", async () => {
    const client = createLlmClient(null);
    expect(await client.list()).toEqual([]);
    await client.remove("x");
    await expect(client.save({ provider: "a", baseUrl: "", model: "m", key: "12345678" })).rejects.toMatchObject({ code: "not_signed_in" });
  });
});
