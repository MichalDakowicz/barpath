import { claudeLimitText, claudeUsageView, parseClaudeLimit, type ClaudeUsage } from "@barpath/core";
import { useCallback, useEffect, useState } from "react";
import { claudeUsage, setClaudeLimit } from "../lib/llm";

/** This month's Claude cost under the saved key, and the monthly limit. Hidden when the server cannot report it. */
export function ClaudeCost() {
  const [usage, setUsage] = useState<ClaudeUsage | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const u = await claudeUsage();
      setUsage(u);
      if (u) setDraft(claudeLimitText(u));
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    const limit = parseClaudeLimit(draft);
    if ("error" in limit) return setError(limit.error);
    setBusy(true);
    setError(null);
    try {
      await setClaudeLimit(limit.usd);
      // Shown at once, so a failed reload cannot leave the old limit on screen.
      setUsage((u) => u && { ...u, limit: Math.round(limit.usd * 1_000_000) });
      setDraft(String(limit.usd));
    } catch {
      setError("Couldn't save the limit. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (failed) {
    return (
      <div className="llm-cost row">
        <span className="log-pr-error" role="alert">
          Couldn't load this month's cost.
        </span>
        <button className="btn" type="button" onClick={() => void load()}>
          Retry
        </button>
      </div>
    );
  }
  if (usage === null) return null;
  if (!usage) return <p className="llm-cost llm-note">Loading this month's cost…</p>;
  const view = claudeUsageView(usage);

  return (
    <div className="llm-cost">
      <strong>{view.spent}</strong>
      <div className={view.paused ? "llm-bar full" : "llm-bar"} aria-hidden="true">
        <span style={{ width: `${view.fraction * 100}%` }} />
      </div>
      {view.split && <span>{view.split}</span>}
      <small className="llm-note">An estimate. Months are counted in UTC.</small>
      {view.paused && (
        <p className="alert" role="status">
          {view.paused}
        </p>
      )}
      <form
        className="llm-limit"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="setting-label" htmlFor="llm-limit">
          Monthly limit ($)
        </label>
        <input
          id="llm-limit"
          className="text-input"
          inputMode="decimal"
          autoComplete="off"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
        />
        <button className="btn" type="submit" disabled={busy || draft === claudeLimitText(usage)}>
          {busy ? "Saving…" : "Save limit"}
        </button>
      </form>
      {error && (
        <p className="log-pr-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
