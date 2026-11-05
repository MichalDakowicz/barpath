import { useState, type FormEvent } from "react";
import { EXERCISES, exerciseById, localDay, prEntry, prOutcome, type EffortScale, type PrOutcome } from "@barpath/core";
import { addSet, getSets } from "../lib/store";

const num = (t: string) => (t.trim() === "" ? undefined : Number(t.replace(",", ".")));

/** Log one lift outside a workout (a max test, a gym PR, an old PR) and say what it beat. */
export function LogPr({ lift, scale, onSaved, onClose }: { lift: string; scale: EffortScale; onSaved: (id: string) => void; onClose: () => void }) {
  const today = localDay(new Date());
  const [form, setForm] = useState({ exerciseId: lift, weight: "", reps: "1", effort: "", day: today });
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ outcome: PrOutcome; text: string } | null>(null);
  const set = (p: Partial<typeof form>) => setForm({ ...form, ...p });

  function save(e: FormEvent) {
    e.preventDefault();
    const r = prEntry({ exerciseId: form.exerciseId, weight: num(form.weight), reps: num(form.reps), effort: num(form.effort), scale, day: form.day });
    if (!r.ok) return setError(r.error);
    setError(null);
    const stored = addSet(r.set);
    const name = exerciseById(stored.exerciseId)?.name ?? "";
    setDone({ outcome: prOutcome(getSets(), stored), text: `${name}, ${stored.weight} kg × ${stored.reps}` });
    onSaved(stored.exerciseId);
  }

  if (done) {
    const { outcome } = done;
    return (
      <section className={`panel log-pr${outcome.kind === "pr" ? " hit" : ""}`} aria-live="polite">
        {outcome.kind === "pr" && <span className="sticker">New PR!</span>}
        <p className="setting-label">Saved · {done.text}</p>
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
          <button className="btn primary" type="button" onClick={() => setDone(null)}>
            Log another
          </button>
          <button className="btn" type="button" onClick={onClose}>
            Done
          </button>
        </div>
      </section>
    );
  }

  return (
    <form className="panel log-pr" onSubmit={save} aria-label="Log a PR">
      <div className="log-pr-grid">
        <label>
          <span className="setting-label">Lift</span>
          <select className="text-input" value={form.exerciseId} onChange={(e) => set({ exerciseId: e.target.value })}>
            {EXERCISES.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="setting-label">Weight, kg</span>
          <input className="text-input" inputMode="decimal" value={form.weight} autoFocus onChange={(e) => set({ weight: e.target.value })} />
        </label>
        <label>
          <span className="setting-label">Reps</span>
          <input className="text-input" inputMode="numeric" value={form.reps} onChange={(e) => set({ reps: e.target.value })} />
        </label>
        <label>
          <span className="setting-label">{scale === "rir" ? "RIR" : "RPE"} (optional)</span>
          <input className="text-input" inputMode="decimal" value={form.effort} placeholder="–" onChange={(e) => set({ effort: e.target.value })} />
        </label>
        <label>
          <span className="setting-label">Date</span>
          <input className="text-input" type="date" max={today} value={form.day} onChange={(e) => set({ day: e.target.value })} />
        </label>
      </div>
      {error && (
        <p className="log-pr-error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button className="btn primary" type="submit">
          Save
        </button>
        <button className="btn" type="button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </form>
  );
}
