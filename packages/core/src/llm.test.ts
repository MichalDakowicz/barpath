import { describe, expect, it } from "vitest";
import { checkLlmForm, DEFAULT_LLM_PROVIDER, GEMINI_FREE_TIER_WARNING, llmErrorMessage, llmProvider, llmProviderLabel, LLM_PROVIDERS, llmTestMessage } from "./llm";

describe("providers", () => {
  it("have ids the database accepts, unique, with https base URLs", () => {
    const ids = LLM_PROVIDERS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of LLM_PROVIDERS) {
      expect(p.id).toMatch(/^[a-z0-9_-]{1,32}$/);
      if (p.baseUrl) expect(p.baseUrl).toMatch(/^https:\/\/[^/]+/);
      expect(p.steps.length).toBeGreaterThan(0);
    }
  });

  it("make Gemini the default and warn about its free tier", () => {
    expect(DEFAULT_LLM_PROVIDER).toBe("gemini");
    expect(llmProvider("gemini")?.warning).toBe(GEMINI_FREE_TIER_WARNING);
    expect(GEMINI_FREE_TIER_WARNING).toMatch(/free/i);
    expect(llmProvider("groq")?.warning).toBeUndefined();
  });

  it("label unknown providers by their id (e.g. a server-side Ollama)", () => {
    expect(llmProviderLabel("groq")).toBe("Groq");
    expect(llmProviderLabel("ollama")).toBe("ollama");
  });
});

describe("checkLlmForm", () => {
  const ok = { provider: "gemini", baseUrl: "", model: "gemini-2.5-flash", key: "AIzaSyExampleKey123" };

  it("accepts a preset provider with a key and a model", () => {
    expect(checkLlmForm(ok)).toBeNull();
    expect(checkLlmForm({ ...ok, key: `  ${ok.key}\n` })).toBeNull();
  });

  it("rejects short keys, keys with spaces and a missing model", () => {
    expect(checkLlmForm({ ...ok, key: "short" })).toMatch(/key/);
    expect(checkLlmForm({ ...ok, key: "has a space in it" })).toMatch(/key/);
    expect(checkLlmForm({ ...ok, model: "  " })).toMatch(/model/);
    expect(checkLlmForm({ ...ok, model: "x".repeat(101) })).toMatch(/model/);
  });

  it("requires an https base URL only for a provider the user types in", () => {
    const custom = { ...ok, provider: "custom", baseUrl: "https://api.example.com/v1" };
    expect(checkLlmForm(custom)).toBeNull();
    expect(checkLlmForm({ ...custom, baseUrl: "http://api.example.com/v1" })).toMatch(/https/);
    expect(checkLlmForm({ ...custom, baseUrl: "api.example.com" })).toMatch(/https/);
    expect(checkLlmForm({ ...custom, baseUrl: "" })).toMatch(/https/);
    expect(checkLlmForm({ ...ok, baseUrl: "not even checked" })).toBeNull();
  });
});

describe("messages", () => {
  it("turn the server's error codes into plain words, with a fallback", () => {
    for (const code of ["bad_key", "bad_model", "bad_base_url", "rate_limited", "not_configured", "cannot_decrypt"]) {
      expect(llmErrorMessage(code)).not.toMatch(/went wrong/);
    }
    expect(llmErrorMessage("server_error")).toMatch(/went wrong/);
    expect(llmErrorMessage(undefined)).toMatch(/went wrong/);
  });

  it("explain a key test", () => {
    expect(llmTestMessage({ ok: true, status: 200, reply: "ok" })).toMatch(/Works/);
    expect(llmTestMessage({ ok: false, status: 401 })).toMatch(/refused this key/);
    // Bug: Gemini refuses a key with a 400, which reads as a bare "answered 400".
    expect(llmTestMessage({ ok: false, status: 400, detail: "API key not valid. Please pass a valid API key." })).toMatch(/refused this key/);
    expect(llmTestMessage({ ok: false, status: 404, detail: "model 'x' not found" })).toContain("model 'x' not found");
    expect(llmTestMessage({ ok: false, status: 429 })).toMatch(/quota/);
    expect(llmTestMessage({ ok: false, status: 0 })).toMatch(/reach/);
    // Bug: a used-up credit reads as a broken key or a bare "answered 402".
    expect(llmTestMessage({ ok: false, status: 402, detail: "Insufficient credits" }, "openrouter")).toMatch(/run out.*openrouter\.ai\/settings\/credits/);
    expect(llmTestMessage({ ok: false, status: 402 }, "custom")).toMatch(/provider's billing page/);
    expect(llmTestMessage({ ok: false, status: 400, detail: "The model `x` has been decommissioned" })).toMatch(/Change model.*decommissioned/);
    expect(llmTestMessage({ ok: false, status: 500, detail: "boom" })).toBe("The provider answered 500: boom");
  });
});
