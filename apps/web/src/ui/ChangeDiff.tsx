import { changeGroups, type CoachChange } from "@barpath/core";
import { useLibraryVersion } from "../lib/exercises";

const MARK = { added: "+", removed: "−", changed: "~" } as const;
const WORD = { added: "Added", removed: "Removed", changed: "Changed" } as const;

/** Only what a change does to the plan, session by session. */
export function ChangeDiff({ change }: { change: CoachChange }) {
  // The names of the exercises can come in after the card.
  useLibraryVersion();
  const groups = changeGroups(change);
  if (!groups.length) return <p className="change-refusal">Same exercises and sets, in a new order.</p>;
  return groups.map((g, i) => (
    <div key={i} className="diff">
      <h4>{g.session}</h4>
      <ul>
        {g.lines.map((l, j) => (
          <li key={j} className={l.kind}>
            <span className="diff-mark" aria-hidden="true">
              {MARK[l.kind]}
            </span>
            <span className="sr-only">{WORD[l.kind]}: </span>
            <strong>{l.name}</strong>
            <span className="diff-sets">
              {l.was && <del>{l.was}</del>}
              {l.was && l.now && <span className="sr-only"> to </span>}
              {l.now && <ins>{l.now}</ins>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  ));
}
