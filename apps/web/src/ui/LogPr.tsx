import { useState, type FormEvent } from "react";
import { EXERCISES, exerciseById, kg, loadOf, localDay, prEntry, prOutcome, type PrOutcome, type Profile } from "@barpath/core";
import { addSet, getSets } from "../lib/store";
import { DatePicker } from "./DatePicker";
import { LiftPicker } from "./LiftPicker";
import { LogPrResult } from "./LogPrResult";
import { PlateInput } from "./PlateInput";

const num = (t: string) => (t.trim() === "" ? undefined : Number(t.replace(",", ".")));

/** Log one lift outside a workout (a max test, a gym PR, an old PR) and say what it beat. */
export function LogPr({ lift, profile, onSaved, onClose }: { lift: string; profile: Profile; onSaved: (id: string) => void; onClose: () => void }) {
  const today = localDay(new Date());
  const [form, setForm] = useState({ exerciseId: lift, weight: "", reps: "1", effort: "", day: today, bodyweight: "", video: "" });
  const [plates, setPlates] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ outcome: PrOutcome; text: string } | null>(null);
  const set = (p: Partial<typeof form>) => setForm({ ...form, ...p });
  const barbell = exerciseById(form.exerciseId)?.barbell ?? false;
  const loaded = barbell && plates.length > 0;
  const scale = profile.effort_scale;

  function save(e: FormEvent) {
    e.preventDefault();
    const r = prEntry({
      exerciseId: form.exerciseId,
      weight: num(form.weight),
      reps: num(form.reps),
      effort: num(form.effort),
      scale,
      day: form.day,
      bodyweight: num(form.bodyweight),
      videoUrl: form.video,
      plates: loaded ? plates : undefined,
      bar: profile.bar_kg,
    });
    if (!r.ok) return setError(r.error);
    setError(null);
    const stored = addSet(r.set);
    setDone({ outcome: prOutcome(getSets(), stored), text: `${exerciseById(stored.exerciseId)?.name}, ${kg(stored.weight)} kg × ${stored.reps}` });
    onSaved(stored.exerciseId);
  }

  if (done) return <LogPrResult {...done} onAgain={() => setDone(null)} onClose={onClose} />;

  return (
    <form className="panel log-pr" onSubmit={save} aria-label="Log a PR">
      <div className="log-pr-lift">
        <span className="setting-label">Lift · {exerciseById(form.exerciseId)?.name}</span>
        <LiftPicker lifts={EXERCISES} value={form.exerciseId} onPick={(exerciseId) => set({ exerciseId })} />
      </div>
      <div className="log-pr-grid">
        <label>
          <span className="setting-label">Weight, kg{loaded ? " · from plates" : ""}</span>
          <input
            className="text-input"
            inputMode="decimal"
            value={loaded ? kg(loadOf(plates, profile.bar_kg)) : form.weight}
            disabled={loaded}
            autoFocus
            onChange={(e) => set({ weight: e.target.value })}
          />
        </label>
        <label>
          <span className="setting-label">Reps</span>
          <input className="text-input" inputMode="numeric" value={form.reps} onChange={(e) => set({ reps: e.target.value })} />
        </label>
        <label>
          <span className="setting-label">{scale === "rir" ? "RIR" : "RPE"} (optional)</span>
          <input className="text-input" inputMode="decimal" value={form.effort} placeholder="–" onChange={(e) => set({ effort: e.target.value })} />
        </label>
        <div className="log-pr-field">
          <span className="setting-label">Date</span>
          <DatePicker label="Date" value={form.day} max={today} onChange={(day) => set({ day })} />
        </div>
        <label>
          <span className="setting-label">Bodyweight, kg (optional)</span>
          <input className="text-input" inputMode="decimal" value={form.bodyweight} placeholder="–" onChange={(e) => set({ bodyweight: e.target.value })} />
        </label>
        <label className="wide">
          <span className="setting-label">Video link (optional)</span>
          <input className="text-input" type="url" value={form.video} placeholder="https://youtu.be/…" onChange={(e) => set({ video: e.target.value })} />
        </label>
      </div>
      {barbell && <PlateInput perSide={plates} stock={profile.plates} bar={profile.bar_kg} onChange={setPlates} />}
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
