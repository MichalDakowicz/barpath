import type { Exercise } from "@barpath/core";

/** A plate seen face-on, in the lift's colour: a circle with the hole inside. */
export function PlateIcon({ accent, size = 28 }: { accent: Exercise["accent"]; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={`plate-icon ${accent}`}>
      <circle cx="12" cy="12" r="10.5" className="rim" />
      <circle cx="12" cy="12" r="3.2" className="hole" />
    </svg>
  );
}

/** One plate per lift, each in its own colour. Names live in the tooltip and label. */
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
          className={e.id === value ? "on" : undefined}
          onClick={() => onPick(e.id)}
        >
          <PlateIcon accent={e.accent} />
        </button>
      ))}
    </div>
  );
}
