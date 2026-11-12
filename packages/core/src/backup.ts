import { parseBlocks } from "./blocks";
import { exerciseById } from "./exercises";
import type { Gym } from "./gym";
import type { ExerciseNote } from "./notes";
import type { Plan, Workout } from "./plan";
import type { ExercisePref } from "./prefs";
import type { Profile } from "./profile";
import type { StoredSet } from "./sync";

// Full export and import. Everything the user owns, as JSON; never LLM keys (those can't be
// read back by design). Version 1 files (sets only) still import.

export const BACKUP_VERSION = 2;

export interface Backup {
  version: 2;
  exportedAt: string;
  profile: Partial<Profile>;
  sets: StoredSet[];
  plans: Plan[];
  workouts: Workout[];
  gyms: Gym[];
  prefs: ExercisePref[];
  notes: ExerciseNote[];
}

export type BackupParts = Omit<Backup, "version" | "exportedAt">;

export const buildBackup = (parts: BackupParts, now = new Date()): Backup => ({ version: 2, exportedAt: now.toISOString(), ...parts });

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : []);

/** A logged set that can be trusted enough to import. */
function validSet(s: Record<string, unknown>): boolean {
  return (
    typeof s.id === "string" &&
    typeof s.exerciseId === "string" &&
    typeof s.weight === "number" &&
    s.weight >= 0 &&
    s.weight <= 1000 &&
    typeof s.reps === "number" &&
    Number.isInteger(s.reps) &&
    s.reps >= 1 &&
    s.reps <= 100 &&
    typeof s.at === "string" &&
    !Number.isNaN(Date.parse(s.at))
  );
}

const withId = (s: Record<string, unknown>) => typeof s.id === "string" && s.id.length > 0;

/** A plan with its cycle checked: invalid blocks leave it block-less, and a start that isn't a date is dropped. */
function cleanPlan(p: Record<string, unknown>): Plan {
  const { blocks, cycleStart, ...rest } = p;
  const parsed = parseBlocks(blocks);
  const start = typeof cycleStart === "string" && !Number.isNaN(Date.parse(cycleStart)) ? cycleStart : undefined;
  return { ...rest, ...(parsed.length ? { blocks: parsed, ...(start ? { cycleStart: start } : {}) } : {}) } as unknown as Plan;
}

export type ParsedBackup = { ok: true; parts: BackupParts; skipped: number } | { ok: false; error: string };

/** Reads an export file. Bad rows are skipped and counted, not fatal. */
export function parseBackup(text: string): ParsedBackup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file isn't JSON." };
  }
  if (!isObj(data) || (data.version !== 1 && data.version !== 2)) return { ok: false, error: "That isn't a Barpath export." };
  const rawSets = arr(data.sets);
  const sets = rawSets.filter(validSet) as unknown as StoredSet[];
  const parts: BackupParts = {
    profile: isObj(data.profile) ? (data.profile as Partial<Profile>) : {},
    sets,
    plans: arr(data.plans).filter(withId).map(cleanPlan),
    workouts: arr(data.workouts).filter(withId) as unknown as Workout[],
    gyms: arr(data.gyms).filter(withId) as unknown as Gym[],
    prefs: arr(data.prefs).filter(withId) as unknown as ExercisePref[],
    notes: arr(data.notes).filter(withId) as unknown as ExerciseNote[],
  };
  return { ok: true, parts, skipped: rawSets.length - sets.length };
}

const CSV_HEAD = ["date", "time", "exercise", "exercise_id", "weight_kg", "reps", "rpe", "set_type", "skipped", "target_weight_kg", "target_reps", "target_rir", "bodyweight_kg", "video_url"];

const cell = (v: string | number | undefined | null) => {
  const s = v === undefined || v === null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** One row per set, oldest first, in UTC. */
export function setsToCsv(sets: readonly StoredSet[]): string {
  const rows = [...sets]
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((s) =>
      [
        s.at.slice(0, 10),
        s.at.slice(11, 19),
        exerciseById(s.exerciseId)?.name ?? s.exerciseId,
        s.exerciseId,
        s.weight,
        s.reps,
        s.rpe,
        s.kind ?? "normal",
        s.skipped ? "yes" : "",
        s.target?.weight,
        s.target?.reps,
        s.target?.rir,
        s.bodyweight,
        s.videoUrl,
      ]
        .map(cell)
        .join(","),
    );
  return [CSV_HEAD.join(","), ...rows].join("\n") + "\n";
}

/** Items from an import that aren't here yet, by id. */
export const newById = <T extends { id: string }>(here: readonly T[], incoming: readonly T[]) => {
  const ids = new Set(here.map((x) => x.id));
  return incoming.filter((x) => !ids.has(x.id));
};
