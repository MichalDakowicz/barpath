import { WEEKDAYS } from "@barpath/core";

/** Mon–Sun toggles; picked days go orange. */
export function DayToggles({ days, labelledBy, onToggle }: { days: number[]; labelledBy: string; onToggle: (day: number) => void }) {
  return (
    <div className="plan-days" role="group" aria-labelledby={labelledBy}>
      {WEEKDAYS.map((label, i) => (
        <button key={label} type="button" aria-pressed={days.includes(i + 1)} onClick={() => onToggle(i + 1)}>
          {label}
        </button>
      ))}
    </div>
  );
}
