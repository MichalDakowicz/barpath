import { checkLlmForm, CLAUDE_MODELS_LINE, CLAUDE_PROVIDER, DEFAULT_LLM_PROVIDER, llmErrorMessage, llmProvider, LLM_PROVIDERS, type LlmKeyInfo } from "@barpath/core";
import { useState } from "react";
import { LlmCallError, saveLlmKey } from "../lib/llm";
import { Pills } from "./Pills";

const PROVIDER_OPTIONS = LLM_PROVIDERS.map((p) => ({ id: p.id, label: p.label }));

/** Pick a provider, follow its steps, paste the key. The key lives in this form only until it is saved. */
export function LlmKeyForm({ saved, onSaved }: { saved: LlmKeyInfo[]; onSaved: (provider: string) => void }) {
  const [provider, setProvider] = useState(DEFAULT_LLM_PROVIDER);
  // Null until typed in: then the field follows the saved key's model, which can change above.
  const [typed, setTyped] = useState<string | null>(null);
  const [baseUrl, setBaseUrl] = useState("");
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const preset = llmProvider(provider)!;
  const claude = provider === CLAUDE_PROVIDER;
  const existing = saved.find((k) => k.provider === provider);
  const model = typed ?? (claude ? preset.model : (existing?.model ?? preset.model));

  function pick(id: string) {
    const had = saved.find((k) => k.provider === id);
    setProvider(id);
    setTyped(null);
    setBaseUrl(had?.base_url ?? "");
    setKey("");
    setError(null);
  }

  async function save() {
    const problem = checkLlmForm({ provider, baseUrl, model, key });
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      await saveLlmKey({ provider, baseUrl: preset.baseUrl ?? baseUrl.trim(), model, key });
      setKey("");
      setTyped(null);
      onSaved(provider);
    } catch (e) {
      setError(llmErrorMessage(e instanceof LlmCallError ? e.code : undefined));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="llm-form"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Pills label="Provider" options={PROVIDER_OPTIONS} value={provider} onChange={pick} />

      <ol className="llm-steps">
        {preset.steps.map((s, i) => (
          <li key={s}>
            {s}
            {i === 0 && preset.keyUrl && (
              <>
                {" "}
                <a href={preset.keyUrl} target="_blank" rel="noreferrer">
                  Open {new URL(preset.keyUrl).hostname}
                </a>
              </>
            )}
          </li>
        ))}
      </ol>

      {preset.warning && (
        <p className="alert" role="note">
          {preset.warning}
        </p>
      )}

      {preset.baseUrl === null && (
        <label className="setting">
          <span className="setting-label">Base URL</span>
          <input className="text-input" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://api.example.com/v1" autoComplete="off" spellCheck={false} />
        </label>
      )}
      {claude ? (
        <p className="llm-note llm-models">{CLAUDE_MODELS_LINE}</p>
      ) : (
        <label className="setting">
          <span className="setting-label">Model</span>
          <input className="text-input" value={model} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
        </label>
      )}
      <label className="setting">
        <span className="setting-label">{existing ? "New key" : "API key"}</span>
        <input
          className="text-input"
          type="password"
          name="llm-api-key"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder={existing ? `Replaces the key ending ${existing.key_last4}` : "Paste it here"}
          autoComplete="off"
          spellCheck={false}
        />
      </label>

      {error && (
        <p className="log-pr-error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button className="btn primary" type="submit" disabled={busy || !key.trim()}>
          {busy ? "Saving…" : existing ? "Replace key" : "Save key"}
        </button>
        <small className="llm-note">Encrypted on the server. Neither this site nor the phone app can read it back.</small>
      </div>
    </form>
  );
}
