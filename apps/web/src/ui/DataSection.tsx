import { useState, type ChangeEvent } from "react";
import { parseBackup, readExport, type ImportedSet, type Profile } from "@barpath/core";
import { exportCsv, exportJson, importParts } from "../lib/backup";
import { clearLocalSets, loadSample } from "../lib/store";
import { CsvImport } from "./CsvImport";

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Profile section: export everything, CSV of sets, import an export; sample data in local mode. */
export function DataSection({ profile, signedIn, onUpdate, onImported }: { profile: Profile; signedIn: boolean; onUpdate: (p: Partial<Profile>) => void; onImported: () => void }) {
  const [note, setNote] = useState<string | null>(null);
  const [unit, setUnit] = useState<"kg" | "lb">("kg");
  const [review, setReview] = useState<{ sets: ImportedSet[]; source: string } | null>(null);

  async function onCsv(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const r = readExport(await file.text(), unit);
    if (!r.ok) return setNote(r.error);
    setNote(r.skipped ? `Left out ${r.skipped} rows without weight and reps (cardio, timed holds).` : null);
    setReview({ sets: r.sets, source: r.source === "strong" ? "Strong" : "Hevy" });
  }

  async function run(work: () => Promise<string | void>) {
    try {
      setNote((await work()) ?? null);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Something went wrong.");
    }
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await run(async () => {
      const parsed = parseBackup(await file.text());
      if (!parsed.ok) return parsed.error;
      const r = await importParts(parsed.parts, signedIn, onUpdate);
      onImported();
      const bits = [count(r.sets, "set"), count(r.plans, "plan"), count(r.workouts, "workout"), count(r.gyms, "gym"), count(r.prefs, "exercise preference"), count(r.notes, "note"), count(r.feedback, "feedback answer"), count(r.landmarks, "volume landmark"), count(r.metrics, "health reading"), count(r.checkins, "check-in"), count(r.coachNotes, "coach note")];
      const skipped = parsed.skipped + r.unknown;
      return `Imported ${bits.join(", ")}. Anything already here was left as is.${skipped ? ` Skipped ${count(skipped, "set")} that couldn't be read.` : ""}`;
    });
  }

  return (
    <section className="section" aria-labelledby="data">
      <div className="section-head">
        <h2 className="h2" id="data">
          Your data
        </h2>
        <span>yours to take anywhere</span>
      </div>
      <div className="panel">
        <div className="row">
          <button className="btn" type="button" onClick={() => void run(() => exportJson(profile, signedIn))}>
            Export everything (JSON)
          </button>
          <button className="btn" type="button" onClick={exportCsv}>
            Sets as CSV
          </button>
          <label className="btn">
            Import from Strong or Hevy
            <input type="file" accept="text/csv,.csv" hidden onChange={(e) => void onCsv(e)} />
          </label>
          <label className="unit-pick">
            <span className="setting-label">Strong weights in</span>
            <select className="text-input" value={unit} onChange={(e) => setUnit(e.target.value as "kg" | "lb")}>
              <option value="kg">kg</option>
              <option value="lb">lb</option>
            </select>
          </label>
          <label className="btn">
            Import a Barpath export
            <input type="file" accept="application/json,.json" hidden onChange={(e) => void onFile(e)} />
          </label>
          {!signedIn && (
            <button className="btn" type="button" onClick={loadSample}>
              Load sample data
            </button>
          )}
          {!signedIn && (
            <button
              className="btn"
              type="button"
              onClick={() => {
                if (window.confirm("Delete every set saved in this browser? This can't be undone.")) clearLocalSets();
              }}
            >
              Clear this browser
            </button>
          )}
        </div>
        {review && (
          <CsvImport
            {...review}
            signedIn={signedIn}
            onDone={(n) => {
              setReview(null);
              setNote(n);
            }}
          />
        )}
        {note && (
          <p className="data-note" role="status">
            {note}
          </p>
        )}
        <p className="muted" style={{ margin: 0, fontSize: 14 }}>
          {signedIn
            ? "The export has your sets, plans, workouts, gyms, exercise preferences, notes, workout feedback, volume landmarks, health readings, check-ins, coach notes and settings. AI keys are never exported. Deleting your account is under Account."
            : "Sample data adds 8 weeks of made-up sets so you can look around."}
        </p>
      </div>
    </section>
  );
}
