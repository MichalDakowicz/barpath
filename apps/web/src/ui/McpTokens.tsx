import { useCallback, useEffect, useState } from "react";
import { createMcpToken, listMcpTokens, MAX_MCP_TOKENS, mcpConnectorUrl, McpLimitError, mcpTokenMeta, revokeMcpToken, type McpToken } from "../lib/mcpTokens";

const LIMIT_COPY = `You have ${MAX_MCP_TOKENS} links, the maximum. Revoke one to add another.`;

/** Private read/write links for outside AI agents: create (shown once), list, revoke. */
export function McpTokens() {
  const [tokens, setTokens] = useState<McpToken[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setTokens(await listMcpTokens());
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (copied !== "yes") return;
    const t = window.setTimeout(() => setCopied(null), 2000);
    return () => window.clearTimeout(t);
  }, [copied]);

  const atLimit = (tokens?.length ?? 0) >= MAX_MCP_TOKENS;

  async function create() {
    setBusy(true);
    setError(null);
    try {
      setUrl(mcpConnectorUrl(await createMcpToken(label.trim())));
      setCopied(null);
      setLabel("");
      await load();
    } catch (e) {
      if (e instanceof McpLimitError) {
        setError(LIMIT_COPY);
        await load();
      } else setError("Couldn't create the link. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url!);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  }

  async function revoke(id: string) {
    setBusy(true);
    setRevokeError(null);
    try {
      await revokeMcpToken(id);
      setConfirming(null);
      await load();
    } catch {
      setRevokeError("Couldn't revoke it. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="llm-form">
      <p className="llm-intro">
        <strong>Let an AI agent read your training and edit your plans.</strong> Each link is its own key. Anyone with it has full access.
      </p>

      {loadError && (
        <p className="log-pr-error" role="alert">
          Couldn't load your links.
        </p>
      )}

      <div aria-live="polite">
        {url && (
          <section className="mcp-reveal">
            <p style={{ margin: 0 }}>
              <strong>Copy this link now. It won't be shown again.</strong>
            </p>
            <code className="mcp-url">{url}</code>
            <div className="row">
              <button className="btn primary" type="button" onClick={() => void copy()}>
                {copied === "yes" ? "Copied" : "Copy link"}
              </button>
              <button className="btn" type="button" onClick={() => setUrl(null)}>
                Done
              </button>
            </div>
            {copied === "yes" && <p className="llm-ok">Copied to clipboard.</p>}
            {copied === "failed" && <p className="log-pr-error">Couldn't copy. Select the link and copy it by hand.</p>}
            <small className="llm-note">Claude.ai: Settings → Connectors → Add custom connector → paste the link.</small>
          </section>
        )}
      </div>

      {!tokens && !loadError && <p className="llm-intro">Loading…</p>}
      {tokens?.length === 0 && <p className="llm-intro">No links yet.</p>}

      {tokens?.map((t) => (
        <div className="llm-key mcp-token" key={t.id}>
          <div className="mcp-token-head">
            <strong>{t.label}</strong>
            <span>{mcpTokenMeta(t)}</span>
            <button className="btn" type="button" disabled={busy} onClick={() => (setRevokeError(null), setConfirming(t.id))}>
              Revoke
            </button>
          </div>
          {confirming === t.id && (
            <div className="danger-box" role="group" aria-label={`Revoke ${t.label}`}>
              <p style={{ margin: 0 }}>Revoke "{t.label}"? Any agent using it loses access now.</p>
              {revokeError && (
                <p className="log-pr-error" role="alert">
                  {revokeError}
                </p>
              )}
              <div className="row">
                <button className="btn danger" type="button" disabled={busy} onClick={() => void revoke(t.id)}>
                  Revoke link
                </button>
                <button className="btn" type="button" onClick={() => setConfirming(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      ))}

      {atLimit ? (
        <p className="llm-note">{LIMIT_COPY}</p>
      ) : (
        <form
          className="mcp-create"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <label className="setting-label" htmlFor="mcp-label">
            Name this link
          </label>
          <div className="mcp-create-row">
            <input id="mcp-label" className="text-input" value={label} maxLength={40} placeholder="Claude.ai" autoComplete="off" onChange={(e) => setLabel(e.target.value)} />
            <button className="btn primary" type="submit" disabled={busy || !label.trim()}>
              {busy ? "Creating…" : "Create link"}
            </button>
          </div>
          {error && (
            <p className="log-pr-error" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
