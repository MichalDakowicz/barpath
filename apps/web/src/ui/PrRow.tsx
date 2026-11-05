import { exerciseById, kg, kgHalf, PR_LABEL, when, type PrGroup, type PrHit, type StoredSet } from "@barpath/core";

const label = (h: PrHit) => (h.kind === "rep" ? `${h.reps}-rep PR` : PR_LABEL[h.kind]);
const show = (h: PrHit, v = h.value) => (h.kind === "e1rm" ? kgHalf : kg)(v);

/** One set's records: the lead record big, what it beat, a badge per record. */
export function PrRow({ pr, showLift, onEdit }: { pr: PrGroup<StoredSet>; showLift?: boolean; onEdit: (set: StoredSet) => void }) {
  const [lead, ...rest] = pr.hits as [PrHit, ...PrHit[]];
  return (
    <li className="pr-row">
      <span className="pr-main">
        {showLift && <span className="pr-lift">{exerciseById(pr.set.exerciseId)?.name ?? pr.set.exerciseId}</span>}
        <span className="w">{show(lead)} kg</span>
        <span className="muted">
          {kg(pr.set.weight)} × {pr.set.reps} · {lead.previous === null ? "first record" : `was ${show(lead, lead.previous)}`}
          {rest.map((h) => ` · ${label(h)} ${show(h)}`).join("")}
          {pr.set.bodyweight !== undefined && ` · at ${kg(pr.set.bodyweight)} kg bw`}
        </span>
        <span className="pr-links">
          {pr.set.videoUrl && (
            <a href={pr.set.videoUrl} target="_blank" rel="noopener noreferrer">
              ▶ Video
            </a>
          )}
          <button type="button" onClick={() => onEdit(pr.set)}>
            Edit
          </button>
        </span>
      </span>
      <span className="pr-side">
        <span className="pr-badges">
          {pr.hits.map((h) => (
            <span key={h.kind} className="badge">
              {label(h)}
            </span>
          ))}
        </span>
        <span className="muted">{when(pr.set.at)}</span>
      </span>
    </li>
  );
}
