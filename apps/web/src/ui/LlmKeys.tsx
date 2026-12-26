import { CLAUDE_MODELS_LINE, CLAUDE_PROVIDER, llmErrorMessage, llmProviderLabel, llmTestMessage, type LlmKeyInfo } from "@barpath/core";
import { useCallback, useEffect, useState } from "react";
import { sessionProviders } from "../lib/useCoachChat";
import { listLlmKeys, LlmCallError, removeLlmKey, setLlmModel, testLlmKey } from "../lib/llm";
import { ClaudeCost } from "./ClaudeCost";
import { LlmKeyForm } from "./LlmKeyForm";
import { LlmModelPicker } from "./LlmModelPicker";

type Note = { text: string; good: boolean };

/** The user's own AI key for the coach: saved keys with their model, Test and Remove, and the form to add one. */
export function LlmKeys() {
  const [keys, setKeys] = useState<LlmKeyInfo[] | null>(null);
  const [notes, setNotes] = useState<Record<string, Note | undefined>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await listLlmKeys();
      setKeys(list);
      sessionProviders().setKeys(list);
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const note = (provider: string, n: Note | undefined) => setNotes((prev) => ({ ...prev, [provider]: n }));

  async function test(provider: string) {
    setBusy(provider);
    note(provider, undefined);
    try {
      const r = await testLlmKey(provider);
      note(provider, { text: llmTestMessage(r), good: r.ok });
    } catch (e) {
      note(provider, { text: llmErrorMessage(e instanceof LlmCallError ? e.code : undefined), good: false });
    } finally {
      setBusy(null);
    }
  }

  async function changeModel(provider: string, model: string) {
    setBusy(provider);
    note(provider, undefined);
    try {
      await setLlmModel(provider, model);
      // Shown at once, so a failed reload cannot leave the old model on screen.
      setKeys((prev) => prev && prev.map((k) => (k.provider === provider ? { ...k, model } : k)));
      setPicking(null);
      note(provider, { text: "Model changed. Press Test to try it.", good: true });
    } catch (e) {
      note(provider, { text: llmErrorMessage(e instanceof LlmCallError ? e.code : undefined), good: false });
    } finally {
      setBusy(null);
    }
  }

  async function remove(provider: string) {
    setBusy(provider);
    try {
      await removeLlmKey(provider);
      await load();
      note(provider, undefined);
    } catch {
      note(provider, { text: "Couldn't remove it. Check your connection and try again.", good: false });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="llm">
      <p className="llm-intro">
        <strong>Connect your own AI key to switch the coach on.</strong> Without one, Barpath works as a tracker with its algorithms.
      </p>

      {loadError && (
        <p className="log-pr-error" role="alert">
          Couldn't load your saved keys.
        </p>
      )}

      {keys?.map((k) => (
        <div className="llm-key" key={k.provider}>
          <div className="llm-key-head">
            <strong>{llmProviderLabel(k.provider)}</strong>
            <span>
              {k.provider === CLAUDE_PROVIDER ? CLAUDE_MODELS_LINE : k.model} · key ending {k.key_last4}
            </span>
            <span className="row">
              {k.provider !== CLAUDE_PROVIDER && (
                <button className="btn" type="button" disabled={busy === k.provider} onClick={() => setPicking(picking === k.provider ? null : k.provider)}>
                  {picking === k.provider ? "Cancel" : "Change model"}
                </button>
              )}
              <button className="btn" type="button" disabled={busy === k.provider} onClick={() => void test(k.provider)}>
                {busy === k.provider ? "Working…" : "Test"}
              </button>
              <button className="btn" type="button" disabled={busy === k.provider} onClick={() => void remove(k.provider)}>
                Remove
              </button>
            </span>
          </div>
          {notes[k.provider] && (
            <p className={notes[k.provider]!.good ? "llm-ok" : "log-pr-error"} role="status">
              {notes[k.provider]!.text}
            </p>
          )}
          {picking === k.provider && <LlmModelPicker saved={k} busy={busy === k.provider} onPick={(model) => void changeModel(k.provider, model)} onClose={() => setPicking(null)} />}
          {k.provider === CLAUDE_PROVIDER && <ClaudeCost />}
        </div>
      ))}

      <LlmKeyForm saved={keys ?? []} onSaved={() => void load()} />
    </div>
  );
}
