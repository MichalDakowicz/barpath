import { acceptLabel, changeLabel, changeName, changeState, isNewPlan, newPlanOf, type CoachChange } from "@barpath/core";
import { memo, useEffect, useRef, useState } from "react";
import { useDecision } from "../lib/useDecision";
import { ChangeDiff } from "./ChangeDiff";
import { PlanProposal } from "./PlanProposal";
import "./change-card.css";

/** A summary longer than this is a sentence, not a title. */
const LONG_NAME = 60;

/** Element id of a change's card, to scroll to it. */
export const changeCardId = (id: string) => `change-${id}`;

/** A coach change: a proposal to accept or turn down, folded to one line with Undo once that is settled. */
export const ChangeCard = memo(function ChangeCard({ change, onDone }: { change: CoachChange; onDone: () => void }) {
  const proposed = change.status === "proposed";
  const [open, setOpen] = useState(proposed);
  const { busy, error, refusal, accept, reject, undo } = useDecision(change, onDone);
  const card = useRef<HTMLElement>(null);
  const status = useRef(change.status);

  // The buttons that were pressed go away with the choice: the keyboard goes on from the card itself.
  useEffect(() => {
    if (status.current === change.status) return;
    status.current = change.status;
    setOpen(proposed);
    if (document.activeElement === document.body) card.current?.focus({ preventScroll: true });
  }, [change.status, proposed]);

  const draft = isNewPlan(change) ? newPlanOf(change.after) : null;
  const canUndo = !proposed && change.status !== "undone" && !refusal;
  const undoButton = canUndo && (
    <button className="text-btn" type="button" disabled={busy !== null} onClick={() => void undo()}>
      {busy === "undo" ? "Undoing…" : "Undo"}
    </button>
  );
  const problem = error && (
    <p className="change-error" role="alert">
      {error}
    </p>
  );
  const name = changeName(change);

  if (!open || change.kind === "profile") {
    return (
      <section ref={card} tabIndex={-1} id={changeCardId(change.id)} className={`change-line ${change.status}`} aria-label={`${changeLabel(change)}: ${name}, ${changeState(change)}`}>
        <span className="change-state">{changeState(change)}</span>
        {change.kind === "profile" ? (
          <span className="change-name">{name}</span>
        ) : (
          <button type="button" className="change-name" aria-expanded={false} onClick={() => setOpen(true)}>
            <span>{name}</span>
          </button>
        )}
        {undoButton}
        {problem}
      </section>
    );
  }

  return (
    <section ref={card} tabIndex={-1} id={changeCardId(change.id)} className="change-card" aria-label={`${changeLabel(change)}: ${name}`} aria-busy={busy !== null}>
      <header>
        <p className="change-kind">
          <span>{changeLabel(change)}</span>
          {!proposed && <span>{changeState(change)}</span>}
        </p>
        <h3 className={name.length > LONG_NAME ? "long" : undefined}>{name}</h3>
      </header>
      {draft ? <PlanProposal draft={draft} /> : !isNewPlan(change) && <ChangeDiff change={change} />}
      {refusal && <p className="change-refusal">{refusal}</p>}
      {problem}
      <div className="change-actions">
        {proposed ? (
          <>
            {!refusal && (draft || !isNewPlan(change)) && (
              <button className="btn primary" type="button" disabled={busy !== null} onClick={() => void accept()}>
                {busy === "accept" ? "Saving…" : acceptLabel(change)}
              </button>
            )}
            <button className="btn" type="button" disabled={busy !== null} onClick={() => void reject()}>
              {busy === "reject" ? "Saving…" : "No thanks"}
            </button>
          </>
        ) : (
          <>
            {undoButton}
            <button className="text-btn" type="button" aria-expanded onClick={() => setOpen(false)}>
              Close
            </button>
          </>
        )}
      </div>
    </section>
  );
});
