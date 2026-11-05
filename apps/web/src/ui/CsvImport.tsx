import { useState } from "react";
import { matchNames, type Exercise, type ImportedSet, type NameMatch } from "@barpath/core";
import { importFromApp } from "../lib/backup";
import { LiftSearch } from "./LiftSearch";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

interface Row extends NameMatch {
  include: boolean;
}

/** Review step for a Strong / Hevy import: confirm or change each exercise name's match. */
export function CsvImport({ sets, source, signedIn, onDone }: { sets: ImportedSet[]; source: string; signedIn: boolean; onDone: (note: string) => void }) {
  const [rows, setRows] = useState<Row[]>(() => matchNames(sets).map((m) => ({ ...m, include: m.match !== null && m.sure })));
  const [busy, setBusy] = useState(false);
  const patch = (name: string, p: Partial<Row>) => setRows(rows.map((r) => (r.name === name ? { ...r, ...p } : r)));
  const chosen = rows.filter((r) => r.include && r.match);
  const count = chosen.reduce((n, r) => n + r.count, 0);

  async function go() {
    setBusy(true);
    try {
      const r = await importFromApp(sets, new Map(chosen.map((x) => [x.name, x.match!.id])), signedIn);
      onDone(`Imported ${plural(r.sets, "set")} in ${plural(r.workouts, "workout")} from ${source}.${r.skipped ? ` ${plural(r.skipped, "set")} were already here.` : ""}`);
    } catch (e) {
      onDone(e instanceof Error ? e.message : "The import failed.");
    }
  }

  return (
    <div className="csv-import">
      <p className="muted" style={{ margin: 0 }}>
        {sets.length} sets from {source}. Check the matches marked <strong>check</strong>, then import. Unticked exercises are left out.
      </p>
      <ul className="csv-map">
        {rows.map((r) => (
          <li key={r.name} className={r.match && !r.sure ? "unsure" : undefined}>
            <label className="chip-toggle">
              <input type="checkbox" checked={r.include} disabled={!r.match} onChange={(e) => patch(r.name, { include: e.target.checked })} />
              <span>
                <strong>{r.name}</strong> <span className="muted">× {r.count}</span>
              </span>
            </label>
            <span className="csv-match">
              → {r.match ? r.match.name : "no match"}
              {r.match && !r.sure && <span className="badge">check</span>}
            </span>
            <LiftSearch label="Match to" onPick={(e: Exercise) => patch(r.name, { match: e, sure: true, include: true })} />
          </li>
        ))}
      </ul>
      <div className="row">
        <button className="btn primary" type="button" disabled={busy || count === 0} onClick={() => void go()}>
          Import {plural(count, "set")}
        </button>
        <button className="btn" type="button" disabled={busy} onClick={() => onDone("Import cancelled.")}>
          Cancel
        </button>
      </div>
    </div>
  );
}
