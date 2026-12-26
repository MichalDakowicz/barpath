import { planCard, type NewPlanDraft } from "@barpath/core";
import { useId, useMemo, useRef, useState } from "react";
import { useLibraryVersion } from "../lib/exercises";

/** A whole plan at a glance: when, the cycle, and one training day at a time. */
export function PlanProposal({ draft }: { draft: NewPlanDraft }) {
  // The names of the exercises can come in after the card.
  const library = useLibraryVersion();
  const plan = useMemo(() => planCard(draft), [draft, library]);
  const [at, setAt] = useState(0);
  const tabs = useRef<HTMLDivElement>(null);
  const id = useId();

  const go = (i: number) => {
    const next = (i + plan.days.length) % plan.days.length;
    setAt(next);
    tabs.current?.querySelectorAll<HTMLElement>("[role=tab]")[next]?.focus();
  };

  return (
    <>
      <div className="proposal-top">
        <p>{plan.schedule}</p>
        {plan.weeks > 0 && (
          <div className="proposal-cycle">
            <div className="proposal-weeks" aria-hidden="true">
              {plan.blocks.map((b) => (
                <span key={b.id} className={`kind-${b.kind}`} style={{ flexGrow: b.weeks }} />
              ))}
            </div>
            <p className="sr-only">{plan.weeks}-week cycle:</p>
            <ol>
              {plan.blocks.map((b) => (
                <li key={b.id} className={`kind-${b.kind}`}>
                  {b.label} {b.weeks} wk
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
      <div
        ref={tabs}
        className="proposal-tabs"
        role="tablist"
        aria-label="Training days"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") go(at + 1);
          else if (e.key === "ArrowLeft") go(at - 1);
        }}
      >
        {plan.days.map((d, i) => (
          <button key={d.id} type="button" role="tab" id={`${id}-tab-${i}`} aria-selected={i === at} aria-controls={`${id}-day-${i}`} tabIndex={i === at ? 0 : -1} onClick={() => setAt(i)}>
            {d.tab}
          </button>
        ))}
      </div>
      {/* All days lie on one spot, so the card keeps the height of the longest one. */}
      <div className="proposal-days">
        {plan.days.map((d, i) => (
          <div key={d.id} role="tabpanel" id={`${id}-day-${i}`} aria-labelledby={`${id}-tab-${i}`} className={i === at ? "on" : undefined}>
            <h4>{d.name}</h4>
            <ul>
              {d.exercises.map((e, j) => (
                <li key={j}>
                  <strong>{e.name}</strong> <span>{e.sets}</span>
                </li>
              ))}
            </ul>
            {d.weightNote && <p className="proposal-note">{d.weightNote}</p>}
          </div>
        ))}
      </div>
    </>
  );
}
