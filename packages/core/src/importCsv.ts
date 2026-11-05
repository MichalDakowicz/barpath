import { allExercises, searchExercises, type Exercise } from "./exercises";
import type { SetKind } from "./setKind";

// Importing history from other apps' CSV exports (Strong, Hevy): parse, map their exercise
// names onto ours (sure matches go straight in, unsure ones are confirmed by the user), and
// group sets back into the sessions they came from.

export type CsvSource = "strong" | "hevy";

export interface ImportedSet {
  /** Their exercise name, as written in the file. */
  name: string;
  /** Session key: start time + workout name, so sets regroup into workouts. */
  session: string;
  workoutName: string;
  at: string;
  weight: number;
  reps: number;
  rpe?: number;
  kind?: SetKind;
}

export type CsvImport = { ok: true; source: CsvSource; sets: ImportedSet[]; skipped: number } | { ok: false; error: string };

/** RFC 4180-ish: quotes, doubled quotes, and either comma or semicolon separators. */
export function parseCsv(text: string): string[][] {
  const nl = text.indexOf("\n");
  const head = nl < 0 ? text : text.slice(0, nl);
  const sep = (head.match(/;/g)?.length ?? 0) > (head.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (cell += '"'), i++;
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) row.push(cell), (cell = "");
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

/** "2023-05-01 18:30:00" (Strong) or "1 May 2023, 18:30" (Hevy), read as local time. */
export function parseWhen(s: string): Date | null {
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (iso) return new Date(+iso[1]!, +iso[2]! - 1, +iso[3]!, +iso[4]!, +iso[5]!, +(iso[6] ?? 0));
  const hevy = s.match(/^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4}),? (\d{1,2}):(\d{2})/);
  if (hevy && MONTHS[hevy[2]!.toLowerCase()] !== undefined) return new Date(+hevy[3]!, MONTHS[hevy[2]!.toLowerCase()]!, +hevy[1]!, +hevy[4]!, +hevy[5]!);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

const LB = 0.45359237;
const num = (s: string | undefined) => (s === undefined || s.trim() === "" ? undefined : Number(s.replace(",", ".")));

/** Reads a Strong or Hevy export. Rows without weight and reps (cardio, timed holds) are skipped. */
export function readExport(text: string, unit: "kg" | "lb" = "kg"): CsvImport {
  const rows = parseCsv(text.replace(/^﻿/, ""));
  const head = rows[0]?.map((h) => h.trim().toLowerCase()) ?? [];
  const col = (name: string) => head.findIndex((h) => h === name || h.startsWith(`${name} (`));
  const source: CsvSource | null = col("exercise name") >= 0 && col("set order") >= 0 ? "strong" : col("exercise_title") >= 0 && col("set_index") >= 0 ? "hevy" : null;
  if (!source) return { ok: false, error: "That doesn't look like a Strong or Hevy export." };

  const strong = source === "strong";
  const c = strong
    ? { name: col("exercise name"), when: col("date"), workout: col("workout name"), weight: col("weight"), reps: col("reps"), rpe: col("rpe"), kind: col("set order") }
    : { name: col("exercise_title"), when: col("start_time"), workout: col("title"), weight: head.indexOf("weight_kg") >= 0 ? head.indexOf("weight_kg") : col("weight_lbs"), reps: col("reps"), rpe: col("rpe"), kind: col("set_type") };
  // Hevy says the unit in the column; Strong doesn't, so the user picks it.
  const toKg = strong ? (unit === "lb" ? LB : 1) : head[c.weight] === "weight_lbs" ? LB : 1;

  const sets: ImportedSet[] = [];
  let skipped = 0;
  const offset = new Map<string, number>();
  for (const r of rows.slice(1)) {
    const when = parseWhen(r[c.when] ?? "");
    const weight = num(r[c.weight]);
    const reps = num(r[c.reps]);
    const name = (r[c.name] ?? "").trim();
    if (!when || !name || reps === undefined || !Number.isInteger(reps) || reps < 1 || reps > 100 || weight === undefined || weight < 0) {
      skipped++;
      continue;
    }
    const k = (r[c.kind] ?? "").trim().toLowerCase();
    const kind: SetKind | undefined = k === "w" || k === "warmup" ? "warmup" : k === "f" || k === "failure" ? "failure" : k === "d" || k === "dropset" ? "drop" : undefined;
    const rpe = num(r[c.rpe]);
    const session = `${when.toISOString()}|${r[c.workout] ?? ""}`;
    // Sets in a file share their session's start time; space them a few seconds apart to keep order.
    const n = offset.get(session) ?? 0;
    offset.set(session, n + 1);
    sets.push({
      name,
      session,
      workoutName: (r[c.workout] ?? "").trim() || "Imported workout",
      at: new Date(when.getTime() + n * 5000).toISOString(),
      weight: Math.round(weight * toKg * 100) / 100,
      reps,
      ...(rpe !== undefined && rpe >= 5 && rpe <= 10 ? { rpe } : {}),
      ...(kind ? { kind } : {}),
    });
  }
  return { ok: true, source, sets, skipped };
}

// ---------- name matching ----------

/** Their names for our six starter lifts (Strong and Hevy write equipment in brackets). */
const ALIASES: Record<string, string> = {
  "squat (barbell)": "squat",
  "back squat": "squat",
  "bench press (barbell)": "bench",
  "bench press": "bench",
  "deadlift (barbell)": "deadlift",
  deadlift: "deadlift",
  "overhead press (barbell)": "ohp",
  "overhead press": "ohp",
  "strict military press (barbell)": "ohp",
  "bent over row (barbell)": "row",
  "barbell row": "row",
  "pull up (weighted)": "pullup",
  "weighted pull up": "pullup",
};

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[()\-–,/]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w.endsWith("s") && w.length > 3 ? w.slice(0, -1) : w));

export interface NameMatch {
  name: string;
  /** Sets with this name in the file. */
  count: number;
  match: Exercise | null;
  /** Sure matches go straight in; the rest wait for the user to confirm or change. */
  sure: boolean;
}

/** Best library match for one of their names: an alias or exact name is sure; word overlap is a guess. */
export function matchName(name: string): { match: Exercise | null; sure: boolean } {
  const key = name.trim().toLowerCase();
  const alias = ALIASES[key];
  const all = allExercises();
  if (alias) return { match: all.find((e) => e.id === alias) ?? null, sure: true };
  const exact = all.find((e) => e.name.toLowerCase() === key);
  if (exact) return { match: exact, sure: true };
  const theirs = new Set(words(name));
  let best: Exercise | null = null;
  let score = 0;
  for (const e of all) {
    const ours = new Set(words(e.name));
    const shared = [...theirs].filter((w) => ours.has(w)).length;
    const s = shared / (theirs.size + ours.size - shared);
    if (s > score) (best = e), (score = s);
  }
  if (!best) best = searchExercises(name, 1)[0] ?? null;
  return { match: score >= 0.3 ? best : null, sure: score >= 0.99 };
}

/** One entry per exercise name in the file, most used first. */
export function matchNames(sets: readonly ImportedSet[]): NameMatch[] {
  const counts = new Map<string, number>();
  for (const s of sets) counts.set(s.name, (counts.get(s.name) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count, ...matchName(name) }));
}
