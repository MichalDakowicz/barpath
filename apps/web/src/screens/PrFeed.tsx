import { useState } from "react";
import { EXERCISES, filterPrs, PERIODS, PR_LABEL, prTimeline, type Period, type PrKind } from "@barpath/core";
import { useSets } from "../lib/store";
import { Pills } from "../ui/Pills";
import { PrRow } from "../ui/PrRow";

type KindFilter = PrKind | "any";

const KINDS: { id: KindFilter; label: string }[] = [
  { id: "any", label: "All" },
  ...(Object.entries(PR_LABEL) as [PrKind, string][]).map(([id, label]) => ({ id, label })),
];

/** Every PR across lifts, filtered by lift, record type and period. */
export function PrFeed({ exercise }: { exercise?: string }) {
  const sets = useSets();
  const timeline = prTimeline(sets);
  const lifts = EXERCISES.filter((e) => timeline.some((p) => p.set.exerciseId === e.id));
  const [lift, setLift] = useState(exercise && lifts.some((e) => e.id === exercise) ? exercise : undefined);
  const [kind, setKind] = useState<KindFilter>("any");
  const [period, setPeriod] = useState<Period>("all");
  const prs = filterPrs(timeline, { exerciseId: lift, kind: kind === "any" ? undefined : kind, period });

  return (
    <>
      <header className="page-head">
        <div>
          <p className="eyebrow">
            <span>
              <a href={lift ? `#/records/${lift}` : "#/records"}>Records</a>
            </span>
            <span>{timeline.length} PRs total</span>
          </p>
          <h1 className="title">PR feed</h1>
        </div>
      </header>

      <section className="filters" aria-label="Filters">
        <div className="chips" role="group" aria-label="Lift">
          <button type="button" className="chip" aria-pressed={lift === undefined} onClick={() => setLift(undefined)}>
            All lifts
          </button>
          {lifts.map((e) => (
            <button key={e.id} type="button" className="chip" aria-pressed={e.id === lift} onClick={() => setLift(e.id)}>
              {e.name}
            </button>
          ))}
        </div>
        <div className="row">
          <Pills label="Record type" options={KINDS} value={kind} onChange={setKind} />
          <Pills label="Period" options={PERIODS} value={period} onChange={setPeriod} />
        </div>
      </section>

      {prs.length ? (
        <ol className="sets pr-list" aria-label={`${prs.length} PRs`}>
          {prs.map((p) => (
            <PrRow key={`${p.set.id}-${p.kind}`} pr={p} showLift={lift === undefined} />
          ))}
        </ol>
      ) : (
        <section className="empty">
          <p className="muted" style={{ margin: 0 }}>
            {timeline.length ? "No PRs match these filters." : "No PRs yet. Every set you log on your phone is checked for one."}
          </p>
        </section>
      )}
    </>
  );
}
