import { exerciseById, liftLookups, prescribe, type BlockKind, type PlanSession, type PlanSet } from "@barpath/core";
import { useMemo } from "react";
import { useRound } from "../lib/cycle";
import { useSets } from "../lib/store";

const setText = (s: PlanSet) => `${s.weight ? `${s.weight} kg × ` : ""}${s.reps}${s.rir === undefined ? "" : ` @ RIR ${s.rir}`}${s.kind && s.kind !== "normal" ? ` (${s.kind})` : ""}`;

/** A session as it is trained in one week of the cycle, read-only; lines that differ from the template are marked. */
export function PrescribedSession({ session, kind, week }: { session: PlanSession; kind: BlockKind; week: number }) {
  const round = useRound();
  const sets = useSets();
  const lookups = useMemo(() => liftLookups(sets), [sets]);
  const made = prescribe(session, kind, week, { round, ...lookups });
  return (
    <div className="plan-ex-list">
      {made.exercises.map((e, i) => {
        const base = session.exercises[i]!.sets.map(setText);
        return (
          <div className="plan-ex" key={`${e.exerciseId}-${i}`}>
            <strong>{exerciseById(e.exerciseId)?.name ?? e.exerciseId}</strong>
            <ul className="week-sets">
              {e.sets.map((s, j) => {
                const text = setText(s);
                return (
                  <li key={j} className={text === base[j] ? undefined : "changed"}>
                    <span className="label">Set {j + 1}</span> {text}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
