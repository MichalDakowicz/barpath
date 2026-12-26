import { changeRefusal, cycleWeeks, displaySummary, diffSessions, exerciseById, isNewPlan, newPlanOf, sessionsOf, type CoachChange } from "@barpath/core";
import { useState } from "react";
import { coach } from "../lib/coach";
import { onServerPlans, usePlans } from "../lib/plans";

/** A coach change: a plan proposal to accept or reject, or a change already made that can be undone. */
export function ChangeCard({ change, onDone }: { change: CoachChange; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const plans = usePlans();
  const isNew = isNewPlan(change);
  const draft = isNew ? newPlanOf(change.after) : null;
  const proposed = change.status === "proposed";
  const lines = change.kind === "plan" && !isNew ? diffSessions(sessionsOf(change.before), sessionsOf(change.after)) : [];
  const refusal = changeRefusal(change, plans);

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

  // Refused on the server: the plans loaded after it bring the refusal line.
  const settle = () => onServerPlans(() => coach.settlePlan(change));

  return (
    <div className="change-card">
      <p className="change-title">
        <span className="eyebrow">{isNew ? "New plan" : change.kind === "plan" ? "Plan change" : "Profile change"}</span>
        {displaySummary(change.summary)}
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
      {draft && draft.blocks.length > 0 && <p className="label">{cycleWeeks(draft.blocks)}-week strength cycle</p>}
      {draft && (
        <ul className="change-lines">
          {draft.sessions.map((s) => (
            <li key={s.id} className="added">
              <strong>{s.name}</strong> {s.exercises.map((e) => exerciseById(e.exerciseId)?.name ?? e.exerciseId).join(", ")}
            </li>
          ))}
        </ul>
      )}
      {refusal && <p className="muted">{refusal}</p>}
      {error && (
        <p className="log-pr-error" role="alert">
          {error}
        </p>
      )}
      {(proposed || !refusal) && (
        <div className="change-actions">
          {proposed && change.kind === "plan" && (
            <>
              <button className="btn primary" disabled={busy || refusal !== null || (isNew && !draft)} onClick={() => void run(settle)}>
                Accept
              </button>
              <button className="btn" disabled={busy} onClick={() => void run(() => onServerPlans(() => coach.rejectPlan(change)))}>
                Reject
              </button>
            </>
          )}
          {!proposed && change.kind === "plan" && (
            <button className="btn" disabled={busy} onClick={() => void run(settle)}>
              Undo
            </button>
          )}
          {change.kind === "profile" && (
            <button className="btn" disabled={busy} onClick={() => void run(() => coach.undoProfile(change))}>
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
