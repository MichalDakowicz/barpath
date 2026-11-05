import { ICON_STROKE, liftIcon, PLATE_HOLE, type Exercise } from "@barpath/core";

/**
 * The lift's pictogram. Ink is currentColor; plate and head get an outline in the tile colour
 * (--ko) so they stay readable where they cross the body.
 */
export function LiftIcon({ id, size = 36 }: { id: string; size?: number }) {
  const { d, head, plate } = liftIcon(id);
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="lift-icon">
      {d && <path d={d} fill="none" stroke="currentColor" strokeWidth={ICON_STROKE} strokeLinecap="round" strokeLinejoin="round" />}
      {plate && (
        <>
          <circle cx={plate.cx} cy={plate.cy} r={plate.r} fill="currentColor" className="ko" />
          <circle cx={plate.cx} cy={plate.cy} r={plate.r * PLATE_HOLE} className="hole" />
        </>
      )}
      {head && <circle {...head} fill="currentColor" className="ko" />}
    </svg>
  );
}

/** One pictogram per lift; the picked one goes to its accent colour. Names live in the tooltip and label. */
export function LiftPicker({ lifts, value, onPick, label = "Lift" }: { lifts: Exercise[]; value: string | undefined; onPick: (id: string) => void; label?: string }) {
  return (
    <div className="lift-picker" role="radiogroup" aria-label={label}>
      {lifts.map((e) => (
        <button
          key={e.id}
          type="button"
          role="radio"
          aria-checked={e.id === value}
          aria-label={e.name}
          title={e.name}
          className={e.id === value ? `on ${e.accent}` : undefined}
          onClick={() => onPick(e.id)}
        >
          <LiftIcon id={e.id} />
        </button>
      ))}
    </div>
  );
}
