import { diffSessions, isStale, sessionsOf, withSessions, type CoachChange, type Plan } from "@barpath/core";
import { useState } from "react";
import { coach } from "../lib/coach";
import { getPlans, savePlan } from "../lib/plans";

/** A coach change: a plan proposal to accept or reject, or a change already made that can be undone. */
export function ChangeCard({ change, onDone }: { change: CoachChange; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const plan: Plan | undefined = getPlans().find((p) => p.id === change.planId);
  const proposed = change.status === "proposed";
  const before = sessionsOf(change.before);
  const lines = change.kind === "plan" ? diffSessions(before, sessionsOf(change.after)) : [];
  const stale = change.kind === "plan" && !!plan && (proposed ? isStale(before, plan) : false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onDone();
    } catch {
      setError("That didn't go through. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const swap = (sessions: unknown, status: "applied" | "undone") => async () => {
    if (!plan) throw new Error("plan");
    savePlan(withSessions(plan, sessionsOf(sessions), new Date().toISOString()));
    await coach.setStatus(change.id, status);
  };

  return (
    <div className="change-card">
      <p className="change-title">
        <span className="eyebrow">{change.kind === "plan" ? "Plan change" : "Profile change"}</span>
        {change.summary}
      </p>
      {lines.length > 0 && (
        <ul className="change-lines">
          {lines.map((l, i) => (
            <li key={i} className={l.kind}>
              <strong>{l.session}</strong> {l.text}
            </li>
          ))}
        </ul>
      )}
      {stale && <p className="muted">You edited this plan after the coach proposed this, so it can't be applied. Ask for a new version.</p>}
      {!plan && change.kind === "plan" && <p className="muted">The plan this was for no longer exists.</p>}
      {error && (
        <p className="log-pr-error" role="alert">
          {error}
        </p>
      )}
      <div className="change-actions">
        {proposed && change.kind === "plan" && (
          <>
            <button className="btn primary" disabled={busy || stale || !plan} onClick={() => void run(swap(change.after, "applied"))}>
              Accept
            </button>
            <button className="btn" disabled={busy} onClick={() => void run(() => coach.setStatus(change.id, "rejected"))}>
              Reject
            </button>
          </>
        )}
        {!proposed && change.kind === "plan" && plan && (
          <button className="btn" disabled={busy} onClick={() => void run(swap(change.before, "undone"))}>
            Undo
          </button>
        )}
        {change.kind === "profile" && (
          <button className="btn" disabled={busy} onClick={() => void run(() => coach.undoProfile(change))}>
            Undo
          </button>
        )}
      </div>
    </div>
  );
}
