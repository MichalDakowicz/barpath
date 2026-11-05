import type { PrOutcome } from "@barpath/core";

/** After saving a PR entry: what it beat, or that it's the new bar to beat. */
export function LogPrResult({ outcome, text, onAgain, onClose }: { outcome: PrOutcome; text: string; onAgain: () => void; onClose: () => void }) {
  return (
    <section className={`panel log-pr${outcome.kind === "pr" ? " hit" : ""}`} aria-live="polite">
      {outcome.kind === "pr" && <span className="sticker">New PR!</span>}
      <p className="setting-label">Saved · {text}</p>
      {outcome.kind === "pr" ? (
        <ul className="log-pr-lines">
          {outcome.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      ) : (
        <p className="log-pr-msg">{outcome.kind === "baseline" ? "First set at this rep count. That's the bar to beat." : "Not a record this time. Logged anyway."}</p>
      )}
      <div className="row">
        <button className="btn primary" type="button" onClick={onAgain}>
          Log another
        </button>
        <button className="btn" type="button" onClick={onClose}>
          Done
        </button>
      </div>
    </section>
  );
}
