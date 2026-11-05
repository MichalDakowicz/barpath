import { useEffect, useRef, useState } from "react";
import { addDays, CAL_WEEKDAYS, dayLabel, monthGrid, monthLabel, monthOf, shiftMonth } from "@barpath/core";

/** Button showing the day; opens a month calendar. Days after `max` can't be picked. */
export function DatePicker({ value, max, onChange, label }: { value: string; max: string; onChange: (day: string) => void; label: string }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => monthOf(value));
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const pick = (day: string) => {
    onChange(day);
    setOpen(false);
  };
  const toggle = () => {
    setMonth(monthOf(value));
    setOpen(!open);
  };
  const latest = monthOf(max);
  const atEnd = month.year > latest.year || (month.year === latest.year && month.month >= latest.month);
  const nav = (by: number) => setMonth((m) => {
    const next = shiftMonth(m, by);
    return next.year * 12 + next.month > latest.year * 12 + latest.month ? latest : next;
  });

  return (
    <div className="date-picker" ref={box}>
      <button type="button" className="text-input date-btn" aria-label={`${label}: ${dayLabel(value)}`} aria-expanded={open} onClick={toggle}>
        {value === max ? "Today" : value === addDays(max, -1) ? "Yesterday" : dayLabel(value)}
      </button>
      {open && (
        <div className="cal" role="dialog" aria-label="Pick a date">
          <div className="cal-head">
            <button type="button" aria-label="Previous year" onClick={() => nav(-12)}>«</button>
            <button type="button" aria-label="Previous month" onClick={() => nav(-1)}>‹</button>
            <strong>{monthLabel(month)}</strong>
            <button type="button" aria-label="Next month" disabled={atEnd} onClick={() => nav(1)}>›</button>
            <button type="button" aria-label="Next year" disabled={atEnd} onClick={() => nav(12)}>»</button>
          </div>
          <div className="cal-grid">
            {CAL_WEEKDAYS.map((d) => (
              <span key={d} className="cal-dow">{d}</span>
            ))}
            {monthGrid(month).flat().map((day, i) =>
              day === null ? (
                <span key={`pad-${i}`} />
              ) : (
                <button
                  key={day}
                  type="button"
                  disabled={day > max}
                  aria-pressed={day === value}
                  aria-label={dayLabel(day)}
                  className={day === max ? "today" : undefined}
                  onClick={() => pick(day)}
                >
                  {Number(day.slice(8))}
                </button>
              ),
            )}
          </div>
          <div className="row cal-foot">
            <button type="button" className="chip" onClick={() => pick(max)}>Today</button>
            <button type="button" className="chip" onClick={() => pick(addDays(max, -1))}>Yesterday</button>
          </div>
        </div>
      )}
    </div>
  );
}
