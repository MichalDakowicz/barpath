import { parseBlocks } from "./blocks";
import { dedupeCheckins, parseCheckin, type Checkin } from "./checkin";
import type { CoachNote } from "./coach/coachNotes";
import { exerciseById } from "./exercises";
import type { SessionFeedback } from "./feedback";
import type { Gym } from "./gym";
import type { LandmarkOverride } from "./landmarks";
import { METRIC_KINDS, type MetricSample } from "./health";
import { MUSCLES } from "./muscles";
import type { ExerciseNote } from "./notes";
import type { Plan, Workout } from "./plan";
import type { ExercisePref } from "./prefs";
import { EXPERIENCE_OPTIONS, SEX_OPTIONS, SESSION_MINUTES, type Profile } from "./profile";
import type { StoredSet } from "./sync";

// Full export and import. Everything the user owns, as JSON; never LLM keys (those can't be
// read back by design). Version 1 files (sets only) and files from before feedback, health metrics, check-ins or coach notes still import.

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
  /** Version 2 files from before feedback existed lack these two. */
  feedback: SessionFeedback[];
  landmarks: LandmarkOverride[];
  /** Daily health metrics from a watch; files from before them lack this. */
  metrics: MetricSample[];
  /** Morning check-ins; files from before them lack this. */
  checkins: Checkin[];
  /** What the coach remembers; files from before it lack this. */
  coachNotes: CoachNote[];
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

/** A feedback row that can be trusted: ids, a known muscle (or overall) and answers of 0 to 2. */
function validFeedback(f: Record<string, unknown>): boolean {
  const level = (v: unknown) => v === undefined || v === 0 || v === 1 || v === 2;
  return typeof f.id === "string" && !!f.id && typeof f.workoutId === "string" && (f.muscle === "overall" || (MUSCLES as readonly unknown[]).includes(f.muscle)) && level(f.pump) && level(f.workload) && level(f.performance) && level(f.soreness);
}

const landmarkValue = (v: unknown) => v === undefined || (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 40);

/** A daily health metric: a known kind, a real day, a finite value and a source. */
function validMetric(m: Record<string, unknown>): boolean {
  return (
    (METRIC_KINDS as readonly unknown[]).includes(m.kind) &&
    typeof m.day === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(m.day) &&
    !Number.isNaN(Date.parse(m.day)) &&
    typeof m.value === "number" &&
    Number.isFinite(m.value) &&
    typeof m.source === "string" &&
    !!m.source &&
    typeof m.device === "string"
  );
}

/** A coach note the server will take: one bad row would fail them all. The time decides which stop signs are cleared. */
function validCoachNote(n: Record<string, unknown>): boolean {
  return (
    typeof n.id === "string" &&
    /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(n.id) &&
    typeof n.note === "string" &&
    !!n.note &&
    [...n.note].length <= 500 &&
    typeof n.created_at === "string" &&
    /^\d{4}-\d{2}-\d{2}T/.test(n.created_at) &&
    !Number.isNaN(Date.parse(n.created_at))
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

/** The profile fields an export carries (not the onboarding stamp: an import never marks setup as done). */
export const BACKUP_PROFILE_FIELDS = ["display_name", "goal", "tone", "bar_kg", "effort_scale", "plates", "experience", "bodyweight_kg", "height_cm", "sex", "birth_year", "days_per_week", "session_minutes", "priority_lifts"] as const;

const inRange = (v: unknown, min: number, max: number): v is number => typeof v === "number" && v >= min && v <= max;

/** The settings from an export's profile that are valid to apply; files from before onboarding lack the newer ones. */
export function importableProfile(p: Partial<Profile>): Partial<Profile> {
  const out: Partial<Profile> = {};
  if (p.goal === "strength" || p.goal === "hypertrophy" || p.goal === "hybrid") out.goal = p.goal;
  if (p.tone === "buddy" || p.tone === "professional") out.tone = p.tone;
  if (p.effort_scale === "rpe" || p.effort_scale === "rir") out.effort_scale = p.effort_scale;
  if (p.experience && EXPERIENCE_OPTIONS.some((o) => o.value === p.experience)) out.experience = p.experience;
  if (p.sex && SEX_OPTIONS.some((o) => o.value === p.sex)) out.sex = p.sex;
  if (inRange(p.bodyweight_kg, 20, 400)) out.bodyweight_kg = p.bodyweight_kg;
  if (inRange(p.height_cm, 100, 250)) out.height_cm = p.height_cm;
  if (inRange(p.birth_year, 1900, 2100) && Number.isInteger(p.birth_year)) out.birth_year = p.birth_year;
  if (inRange(p.days_per_week, 2, 6) && Number.isInteger(p.days_per_week)) out.days_per_week = p.days_per_week;
  if (SESSION_MINUTES.some((m) => m === p.session_minutes)) out.session_minutes = p.session_minutes!;
  if (Array.isArray(p.priority_lifts) && p.priority_lifts.every((x) => typeof x === "string")) out.priority_lifts = p.priority_lifts;
  return out;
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
    feedback: arr(data.feedback).filter(validFeedback) as unknown as SessionFeedback[],
    landmarks: arr(data.landmarks).filter((l) => (MUSCLES as readonly unknown[]).includes(l.muscle) && landmarkValue(l.mev) && landmarkValue(l.mrv) && !(typeof l.mev === "number" && typeof l.mrv === "number" && l.mev > l.mrv)) as unknown as LandmarkOverride[],
    metrics: arr(data.metrics).filter(validMetric).map((m) => ({ day: m.day, kind: m.kind, value: m.value, source: m.source, device: m.device })) as unknown as MetricSample[],
    checkins: dedupeCheckins(arr(data.checkins).flatMap((c) => parseCheckin(c) ?? [])),
    coachNotes: arr(data.coachNotes).filter(validCoachNote).map((n) => ({ id: n.id, note: n.note, created_at: n.created_at })) as CoachNote[],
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
