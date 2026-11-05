import { useState } from "react";
import { allExercises, searchExercises, type Exercise } from "@barpath/core";
import { useLibraryVersion } from "../lib/exercises";
import { LiftIcon } from "./LiftPicker";

/** Search the whole library by name; picking clears the box. */
export function LiftSearch({ onPick, label = "Find an exercise" }: { onPick: (e: Exercise) => void; label?: string }) {
  useLibraryVersion();
  const [q, setQ] = useState("");
  const hits = searchExercises(q, 12);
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
                {e.equipment && <span className="muted">{e.equipment}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
