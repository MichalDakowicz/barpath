import { useState, type FormEvent } from "react";
import { EXERCISES, exerciseById, kg, loadOf, localDay, prDraft, prEntry, prOutcome, type PrOutcome, type Profile, type StoredSet } from "@barpath/core";
import { addSet, getSets, removeSet, updateSet } from "../lib/store";
import { DatePicker } from "./DatePicker";
import { LiftPicker } from "./LiftPicker";
import { LiftSearch } from "./LiftSearch";
import { LogPrResult } from "./LogPrResult";
import { PlateInput } from "./PlateInput";

const num = (t: string) => (t.trim() === "" ? undefined : Number(t.replace(",", ".")));

interface LogPrProps {
  lift: string;
  profile: Profile;
  /** A logged set to change instead of logging a new one. */
  editing?: StoredSet;
  onSaved: (id: string) => void;
  onClose: () => void;
}

/** Log one lift outside a workout (a max test, a gym PR, an old PR), or fix one, and say what it holds. */
export function LogPr({ lift, profile, editing, onSaved, onClose }: LogPrProps) {
  const today = localDay(new Date());
  const [form, setForm] = useState(() => prDraft(editing ?? null, lift, profile.effort_scale));
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ outcome: PrOutcome; text: string } | null>(null);
  const set = (p: Partial<typeof form>) => setForm({ ...form, ...p });
  const barbell = exerciseById(form.exerciseId)?.barbell ?? false;
  const loaded = barbell && form.plates.length > 0;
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
      plates: loaded ? form.plates : undefined,
      bar: profile.bar_kg,
      keepAt: editing?.at,
    });
    if (!r.ok) return setError(r.error);
    setError(null);
    const stored = editing ? { ...r.set, id: editing.id, ...(editing.workoutId ? { workoutId: editing.workoutId } : {}), ...(editing.kind ? { kind: editing.kind } : {}) } : addSet(r.set);
    if (editing) updateSet(stored);
    setDone({ outcome: prOutcome(getSets(), stored), text: `${exerciseById(stored.exerciseId)?.name}, ${kg(stored.weight)} kg × ${stored.reps}` });
    onSaved(stored.exerciseId);
  }

  function remove() {
    if (!editing || !window.confirm("Delete this set? It can't be undone.")) return;
    removeSet(editing.id);
    onClose();
  }

  if (done) return <LogPrResult {...done} onAgain={editing ? undefined : () => setDone(null)} onClose={onClose} />;

  return (
    <form className="panel log-pr" onSubmit={save} aria-label={editing ? "Edit PR" : "Log a PR"}>
      <div className="log-pr-lift">
        <span className="setting-label">
          {editing ? "Editing · " : "Lift · "}
          {exerciseById(form.exerciseId)?.name}
        </span>
        <LiftPicker lifts={EXERCISES} value={form.exerciseId} onPick={(exerciseId) => set({ exerciseId })} />
        <LiftSearch label="Other exercise" onPick={(e) => set({ exerciseId: e.id })} />
      </div>
      <div className="log-pr-grid">
        <label>
          <span className="setting-label">Weight, kg{loaded ? " · from plates" : ""}</span>
          <input
            className="text-input"
            inputMode="decimal"
            value={loaded ? kg(loadOf(form.plates, profile.bar_kg)) : form.weight}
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
      {barbell && <PlateInput perSide={form.plates} stock={profile.plates} bar={profile.bar_kg} onChange={(plates) => set({ plates })} />}
      {error && (
        <p className="log-pr-error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button className="btn primary" type="submit">
          {editing ? "Save changes" : "Save"}
        </button>
        <button className="btn" type="button" onClick={onClose}>
          Cancel
        </button>
        {editing && (
          <button className="btn" type="button" onClick={remove}>
            Delete
          </button>
        )}
      </div>
    </form>
  );
}
