import { effortText, exerciseById, kg, setKindInfo, targetText, timeLabel, type EffortScale } from "@barpath/core";
import type { StoredSet } from "../lib/store";

/** One logged set as a row: time, weight × reps, details, PR badges, edit and delete. */
export function HistorySet({ set: s, hits, scale, onEdit, onDelete, showName = true }: { set: StoredSet; hits: string[]; scale: EffortScale; onEdit: () => void; onDelete: () => void; showName?: boolean }) {
  const detail = [showName && (exerciseById(s.exerciseId)?.name ?? s.exerciseId), s.kind && setKindInfo(s.kind).name, s.rpe !== undefined && effortText(s.rpe, scale), s.skipped ? "skipped" : targetText(s, scale)].filter(Boolean).join(" · ");
  return (
    <li>
      <span className="n">{timeLabel(s.at)}</span>
      <span>
        <span className={s.skipped ? "w skipped" : "w"}>
          {kg(s.weight)} × {s.reps}
        </span>{" "}
        {detail !== "" && <span className="muted">{detail}</span>}
      </span>
      <span className="row" style={{ gap: 8 }}>
        {hits.map((h) => (
          <span key={h} className="badge">
            {h}
          </span>
        ))}
        <button className="icon-btn" type="button" onClick={onEdit} aria-label="Edit set">
          ✎
        </button>
        <button className="icon-btn" type="button" onClick={onDelete} aria-label="Delete set">
          ✕
        </button>
      </span>
    </li>
  );
}
