import { cycleWeeks, displaySummary, diffSessions, exerciseById, isStale, newPlanOf, previousActiveOf, sessionsOf, toPlan, withSessions, type CoachChange, type Plan } from "@barpath/core";
import { useState } from "react";
import { coach } from "../lib/coach";
import { deletePlan, getPlans, savePlan, setActivePlan } from "../lib/plans";

/** A coach change: a plan proposal to accept or reject, or a change already made that can be undone. */
export function ChangeCard({ change, onDone }: { change: CoachChange; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const plan: Plan | undefined = getPlans().find((p) => p.id === change.planId);
  const isNew = change.kind === "plan" && change.planId === null;
  const draft = isNew ? newPlanOf(change.after) : null;
  const proposed = change.status === "proposed";
  const before = sessionsOf(change.before);
  const lines = change.kind === "plan" && !isNew ? diffSessions(before, sessionsOf(change.after)) : [];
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

  // A new plan takes the change's id, so undoing it can find and remove it.
  const create = async () => {
    if (!draft) throw new Error("draft");
    savePlan(toPlan({ ...draft, notes: [] }, change.id, new Date().toISOString()));
    setActivePlan(change.id);
    await coach.setStatus(change.id, "applied");
  };
  const remove = async () => {
    const back = previousActiveOf(change.before);
    await deletePlan(change.id);
    if (back && getPlans().some((p) => p.id === back)) setActivePlan(back);
    await coach.setStatus(change.id, "undone");
  };

  const swap = (sessions: unknown, status: "applied" | "undone") => async () => {
    if (!plan) throw new Error("plan");
    savePlan(withSessions(plan, sessionsOf(sessions), new Date().toISOString()));
    await coach.setStatus(change.id, status);
  };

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
      {stale && <p className="muted">You edited this plan after the coach proposed this, so it can't be applied. Ask for a new version.</p>}
      {!plan && change.kind === "plan" && !isNew && <p className="muted">The plan this was for no longer exists.</p>}
      {error && (
        <p className="log-pr-error" role="alert">
          {error}
        </p>
      )}
      <div className="change-actions">
        {proposed && change.kind === "plan" && (
          <>
            <button className="btn primary" disabled={busy || stale || (isNew ? !draft : !plan)} onClick={() => void run(isNew ? create : swap(change.after, "applied"))}>
              Accept
            </button>
            <button className="btn" disabled={busy} onClick={() => void run(() => coach.setStatus(change.id, "rejected"))}>
              Reject
            </button>
          </>
        )}
        {!proposed && change.kind === "plan" && (isNew || plan) && (
          <button className="btn" disabled={busy} onClick={() => void run(isNew ? remove : swap(change.before, "undone"))}>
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
