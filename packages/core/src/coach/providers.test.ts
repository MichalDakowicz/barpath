import { describe, expect, it } from "vitest";
import type { LlmKeyInfo } from "../llm";
import { anotherMayAnswer } from "./client";
import { createProviderChoice, newestProvider } from "./providers";

const key = (provider: string, updated_at: string): LlmKeyInfo => ({ provider, base_url: "", model: "m", key_last4: "0000", updated_at });
const keys = [key("gemini", "2026-12-01T10:00:00+00:00"), key("anthropic", "2026-12-02T10:00:00+00:00")];

function make(store = new Map<string, string>(), user = "u1", saved = keys) {
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  return createProviderChoice({ list: async () => saved, userId: user, storage });
}

describe("who answers", () => {
  it("is the newest saved key without a choice, as on the server, whatever order the list has", async () => {
    expect(newestProvider(keys)).toBe("anthropic");
    expect(newestProvider([...keys].reverse())).toBe("anthropic");
    const p = make();
    await p.refresh();
    expect(p.getState()).toEqual({ options: [{ id: "gemini", label: "Gemini" }, { id: "anthropic", label: "Claude" }], active: "anthropic" });
  });

  it("remembers the choice for this user only", async () => {
    const store = new Map<string, string>();
    const first = make(store);
    await first.refresh();
    first.choose("gemini");
    const again = make(store);
    await again.refresh();
    expect(again.current()).toBe("gemini");
    const other = make(store, "u2");
    await other.refresh();
    expect(other.current()).toBe("anthropic");
  });

  // Bug: a message sent before the keys are in goes out without a provider, and the newest key answers: the one that costs money.
  it("knows the remembered choice at once, before the keys are read", () => {
    const p = make(new Map([["barpath.coach.provider.u1", "gemini"]]));
    expect(p.current()).toBe("gemini");
    expect(p.getState().active).toBe("gemini");
  });

  it("falls back to the server's rule when the chosen key is gone, also for a message picked before", async () => {
    const p = make();
    await p.refresh();
    p.choose("gemini");
    p.setKeys([keys[1]!]);
    expect(p.current()).toBe("anthropic");
    expect(p.keep("gemini")).toBe("anthropic");
  });

  it("offers another provider for this one's failures only", () => {
    const error = (status: number, detail?: string) => ({ type: "error" as const, status, detail });
    expect([error(402, "monthly_limit"), error(429, "Quota exceeded"), error(529)].map(anotherMayAnswer)).toEqual([true, true, true]);
    expect([error(429, "rate_limited"), error(0), error(401, "not_signed_in"), error(500, "server_error")].map(anotherMayAnswer)).toEqual([false, false, false, false]);
  });
});
