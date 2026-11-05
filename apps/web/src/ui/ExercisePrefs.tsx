import { exerciseById, PREF_KINDS } from "@barpath/core";
import { clearPref, setPref, usePrefs } from "../lib/prefs";
import { LiftSearch } from "./LiftSearch";
import { Pills } from "./Pills";

/** Profile section: lifts you like, dislike or avoid. The coach will plan around these. */
export function ExercisePrefs() {
  const prefs = usePrefs();
  const sorted = [...prefs].sort((a, b) => (exerciseById(a.id)?.name ?? a.id).localeCompare(exerciseById(b.id)?.name ?? b.id));
  return (
    <section className="section" aria-labelledby="prefs">
      <div className="section-head">
        <h2 className="h2" id="prefs">
          Exercises
        </h2>
        <span>like, dislike or avoid</span>
      </div>
      <div className="panel">
        <LiftSearch label="Add an exercise" onPick={(e) => void setPref(e.id, prefs.find((p) => p.id === e.id)?.pref ?? "like")} />
        {sorted.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            Nothing yet. Liked lifts come first when you pick an exercise; avoided ones go last, marked ⚠.
          </p>
        ) : (
          <ul className="pref-list">
            {sorted.map((p) => (
              <li key={p.id}>
                <span>{exerciseById(p.id)?.name ?? p.id}</span>
                <Pills label={`How you feel about ${exerciseById(p.id)?.name ?? p.id}`} options={PREF_KINDS} value={p.pref} onChange={(k) => void setPref(p.id, k)} />
                <button type="button" className="link-btn" onClick={() => void clearPref(p.id)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
