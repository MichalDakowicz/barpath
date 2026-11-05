import { exerciseById, kg, kgHalf, PR_LABEL, when, type PrEvent } from "@barpath/core";

/** One record in a PR list: what it is now, the set that did it, and what it beat. */
export function PrRow({ pr, showLift }: { pr: PrEvent; showLift?: boolean }) {
  const label = pr.kind === "rep" ? `${pr.reps}-rep PR` : PR_LABEL[pr.kind];
  const show = pr.kind === "e1rm" ? kgHalf : kg;
  return (
    <li className="pr-row">
      <span className="pr-main">
        {showLift && <span className="pr-lift">{exerciseById(pr.set.exerciseId)?.name ?? pr.set.exerciseId}</span>}
        <span className="w">{show(pr.value)} kg</span>
        <span className="muted">
          {kg(pr.set.weight)} × {pr.set.reps} · was {pr.previous === null ? "–" : show(pr.previous)}
          {pr.set.bodyweight !== undefined && ` · at ${kg(pr.set.bodyweight)} kg bw`}
        </span>
        {pr.set.videoUrl && (
          <a className="pr-video" href={pr.set.videoUrl} target="_blank" rel="noopener noreferrer">
            ▶ Video
          </a>
        )}
      </span>
      <span className="pr-side">
        <span className="badge">{label}</span>
        <span className="muted">{when(pr.set.at)}</span>
      </span>
    </li>
  );
}
