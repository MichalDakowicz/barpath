import { useState } from "react";
import { allExercises, byPref, PREF_KINDS, prefOf, searchExercises, type Exercise } from "@barpath/core";
import { useLibraryVersion } from "../lib/exercises";
import { usePrefs } from "../lib/prefs";
import { LiftIcon } from "./LiftPicker";

/** Search the whole library by name; picking clears the box. */
export function LiftSearch({ onPick, label = "Find an exercise" }: { onPick: (e: Exercise) => void; label?: string }) {
  useLibraryVersion();
  const [q, setQ] = useState("");
  const prefs = usePrefs();
  // Liked lifts first and avoided ones last among all matches, then by name match.
  const hits = byPref(searchExercises(q, Infinity), prefs).slice(0, 12);
  return (
    <div className="lift-search">
      <input
        className="text-input"
        type="search"
        aria-label={label}
        placeholder={`${label} (${allExercises().length})`}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {q.trim() !== "" && (
        <ul className="lift-hits" aria-label="Matches">
          {hits.length === 0 && <li className="muted">No match.</li>}
          {hits.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(e);
                  setQ("");
                }}
              >
                <LiftIcon id={e.id} size={22} />
                <span>{e.name}</span>
                {prefOf(prefs, e.id) && (
                  <span className={`pref-mark ${prefOf(prefs, e.id)}`} title={PREF_KINDS.find((k) => k.id === prefOf(prefs, e.id))?.label}>
                    {PREF_KINDS.find((k) => k.id === prefOf(prefs, e.id))?.mark}
                  </span>
                )}
                {e.equipment && <span className="muted">{e.equipment}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
