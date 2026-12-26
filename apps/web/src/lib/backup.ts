import {
  BACKUP_PROFILE_FIELDS,
  buildBackup,
  exerciseById,
  FEEDBACK_COLUMNS,
  feedbackFromRow,
  checkinFromRow,
  checkinToRow,
  feedbackToRow,
  importableProfile,
  CHECKIN_COLUMNS,
  COACH_NOTE_COLUMNS,
  LANDMARK_COLUMNS,
  METRIC_COLUMNS,
  landmarkFromRow,
  landmarkToRow,
  NOTE_COLUMNS,
  noteFromRow,
  noteToRow,
  planToRow,
  setsToCsv,
  WORKOUT_COLUMNS,
  workoutFromRow,
  workoutToRow,
  type BackupParts,
  type ExerciseNoteRow,
  type CheckinRow,
  type CoachNote,
  type FeedbackRow,
  type ImportedSet,
  type LandmarkRow,
  type MetricSample,
  type Profile,
  type StoredSet,
  type WorkoutRow,
} from "@barpath/core";
import { getGyms, saveGym } from "./gyms";
import { getPlans, savePlan } from "./plans";
import { getPrefs, setPref } from "./prefs";
import { getSets, importSets } from "./store";
import { supabase } from "./supabase";

// Full export (everything the account owns) and import (adds what isn't here yet).

function download(name: string, type: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

const stamp = () => new Date().toISOString().slice(0, 10);

/** Every row of a table, read in pages of 1000 (the server's cap on one response); ordered by `order` so pages don't overlap. */
async function readAll<T>(table: string, columns: string, order: string): Promise<{ data: T[]; error: boolean }> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase!.from(table).select(columns).order(order).range(from, from + 999);
    if (error) return { data: [], error: true };
    rows.push(...(data as T[]));
    if (data.length < 1000) return { data: rows, error: false };
  }
}

/** Workouts, setup notes, feedback, landmarks, health metrics, check-ins and coach notes have no web store; read them straight from the server. */
async function serverOnly(signedIn: boolean) {
  if (!signedIn || !supabase) return { workouts: [], notes: [], feedback: [], landmarks: [], metrics: [], checkins: [], coachNotes: [] };
  const [w, n, f, l, m, c, r] = await Promise.all([
    readAll<WorkoutRow>("workout", WORKOUT_COLUMNS, "id"),
    readAll<ExerciseNoteRow>("exercise_note", NOTE_COLUMNS, "id"),
    readAll<FeedbackRow>("session_feedback", FEEDBACK_COLUMNS, "id"),
    readAll<LandmarkRow>("landmark", LANDMARK_COLUMNS, "muscle"),
    readAll<MetricSample>("metric_sample", METRIC_COLUMNS, "id"),
    readAll<CheckinRow>("checkin", CHECKIN_COLUMNS, "id"),
    readAll<CoachNote>("coach_note", COACH_NOTE_COLUMNS, "id"),
  ]);
  if (w.error || n.error || f.error || l.error || m.error || c.error || r.error) throw new Error("Couldn't read your workouts and notes. Check your connection and try again.");
  return {
    workouts: w.data.map(workoutFromRow),
    notes: n.data.map(noteFromRow),
    feedback: f.data.map(feedbackFromRow),
    landmarks: l.data.flatMap((r) => landmarkFromRow(r) ?? []),
    metrics: m.data,
    checkins: c.data.map(checkinFromRow),
    coachNotes: r.data,
  };
}

export async function exportJson(profile: Profile, signedIn: boolean) {
  const { workouts, notes, feedback, landmarks, metrics, checkins, coachNotes } = await serverOnly(signedIn);
  const backup = buildBackup({ profile: Object.fromEntries(BACKUP_PROFILE_FIELDS.map((k) => [k, profile[k]])), sets: getSets(), plans: getPlans(), workouts, gyms: getGyms(), prefs: getPrefs(), notes, feedback, landmarks, metrics, checkins, coachNotes });
  download(`barpath-${stamp()}.json`, "application/json", JSON.stringify(backup, null, 2));
}

export function exportCsv() {
  download(`barpath-sets-${stamp()}.csv`, "text/csv", setsToCsv(getSets()));
}

export interface ImportResult {
  sets: number;
  /** Sets for exercises this app doesn't know; the server would reject them. */
  unknown: number;
  plans: number;
  gyms: number;
  prefs: number;
  workouts: number;
  notes: number;
  feedback: number;
  landmarks: number;
  metrics: number;
  checkins: number;
  coachNotes: number;
}

/**
 * Adds what the file has that this account doesn't (by id); nothing here is overwritten.
 * Imported plans and gyms come in inactive when one is already active.
 */
export async function importParts(parts: BackupParts, signedIn: boolean, onProfile: (p: Partial<Profile>) => void): Promise<ImportResult> {
  const known = parts.sets.filter((s) => exerciseById(s.exerciseId));
  const sets = importSets(known);
  const plansHere = new Set(getPlans().map((p) => p.id));
  const plans = parts.plans.filter((p) => !plansHere.has(p.id));
  const planActive = getPlans().some((p) => p.active);
  const fixedPlans = plans.map((p) => ({ ...p, active: p.active && !planActive }));
  for (const p of fixedPlans) savePlan(p);
  // Workouts point at plans: write imported plans now, not after the edit debounce.
  if (signedIn && supabase && fixedPlans.length) await supabase.from("plan").upsert(fixedPlans.map(planToRow), { ignoreDuplicates: true });
  const gymsHere = new Set(getGyms().map((g) => g.id));
  const gyms = parts.gyms.filter((g) => !gymsHere.has(g.id));
  const gymActive = getGyms().some((g) => g.active);
  for (const g of gyms) saveGym({ ...g, active: g.active && !gymActive });
  const prefsHere = new Set(getPrefs().map((p) => p.id));
  const prefs = parts.prefs.filter((p) => !prefsHere.has(p.id));
  await Promise.all(prefs.map((p) => setPref(p.id, p.pref)));

  let workouts = 0;
  let notes = 0;
  let feedback = 0;
  let landmarks = 0;
  let metrics = 0;
  let checkins = 0;
  let coachNotes = 0;
  if (signedIn && supabase && (parts.workouts.length || parts.notes.length || parts.landmarks.length || parts.metrics.length || parts.checkins.length || parts.coachNotes.length)) {
    if (parts.workouts.length) {
      const { error } = await supabase.from("workout").upsert(parts.workouts.map(workoutToRow), { ignoreDuplicates: true });
      if (!error) workouts = parts.workouts.length;
    }
    if (parts.notes.length) {
      const { error } = await supabase.from("exercise_note").upsert(parts.notes.map(noteToRow), { ignoreDuplicates: true });
      if (!error) notes = parts.notes.length;
    }
    // Feedback points at workouts: only the ones that came with this file are known to exist.
    const known = new Set(parts.workouts.map((x) => x.id));
    const fb = parts.feedback.filter((x) => known.has(x.workoutId));
    if (fb.length && workouts) {
      const { error } = await supabase.from("session_feedback").upsert(fb.map(feedbackToRow), { ignoreDuplicates: true });
      if (!error) feedback = fb.length;
    }
    if (parts.landmarks.length) {
      const { error } = await supabase.from("landmark").upsert(parts.landmarks.map(landmarkToRow), { ignoreDuplicates: true });
      if (!error) landmarks = parts.landmarks.length;
    }
    if (parts.metrics.length) {
      for (let i = 0; i < parts.metrics.length; i += 500) {
        const chunk = parts.metrics.slice(i, i + 500);
        const { error } = await supabase.from("metric_sample").upsert(chunk, { onConflict: "owner,kind,source,device,day", ignoreDuplicates: true });
        if (error) break;
        metrics += chunk.length;
      }
    }
    for (let i = 0; i < parts.checkins.length; i += 500) {
      const chunk = parts.checkins.slice(i, i + 500);
      const { error } = await supabase.from("checkin").upsert(chunk.map(checkinToRow), { onConflict: "owner,day", ignoreDuplicates: true });
      if (error) break;
      checkins += chunk.length;
    }
    if (parts.coachNotes.length) {
      // Their own times come along: the order decides which stop signs are cleared.
      const { data } = await supabase.from("coach_note").upsert(parts.coachNotes, { ignoreDuplicates: true }).select("id");
      coachNotes = data?.length ?? 0;
    }
  }
  const settings = importableProfile(parts.profile);
  if (Object.keys(settings).length) onProfile(settings);
  return { sets, unknown: parts.sets.length - known.length, plans: plans.length, gyms: gyms.length, prefs: prefs.length, workouts, notes, feedback, landmarks, metrics, checkins, coachNotes };
}

/**
 * Sets from another app, mapped to our exercise ids. Each of their sessions becomes a finished
 * workout, so the sets read as training, not as PR entries. Already-imported sets are skipped:
 * ids come from the account and the file's content, so importing the same file twice changes nothing.
 */
export async function importFromApp(sets: readonly ImportedSet[], map: ReadonlyMap<string, string>, signedIn: boolean) {
  const owner = (signedIn && supabase ? (await supabase.auth.getSession()).data.session?.user.id : null) ?? "local";
  const stableId = (text: string) => uuidFrom(`${owner}|${text}`);
  const picked = sets.filter((s) => map.has(s.name));
  const sessions = new Map<string, { id: string; name: string; start: string; end: string }>();
  for (const s of picked) {
    const w = sessions.get(s.session);
    if (w) w.end = s.at > w.end ? s.at : w.end;
    else sessions.set(s.session, { id: await stableId(`w|${s.session}`), name: s.workoutName, start: s.at, end: s.at });
  }
  if (signedIn && supabase && sessions.size) {
    const rows = [...sessions.values()].map((w) => workoutToRow({ id: w.id, name: w.name, startedAt: w.start, endedAt: w.end, exercises: [] }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await supabase.from("workout").upsert(rows.slice(i, i + 500), { ignoreDuplicates: true });
      if (error) throw new Error("Couldn't save the imported workouts. Check your connection and try again.");
    }
  }
  const stored: StoredSet[] = [];
  for (const s of picked) {
    stored.push({
      id: await stableId(`s|${s.session}|${s.at}|${s.name}|${s.weight}|${s.reps}`),
      exerciseId: map.get(s.name)!,
      weight: s.weight,
      reps: s.reps,
      at: s.at,
      workoutId: sessions.get(s.session)!.id,
      ...(s.rpe !== undefined ? { rpe: s.rpe } : {}),
      ...(s.kind ? { kind: s.kind } : {}),
    });
  }
  const added = importSets(stored);
  return { sets: added, workouts: sessions.size, skipped: stored.length - added };
}

/** A UUID derived from text, so the same row always gets the same id. */
async function uuidFrom(text: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))).slice(0, 16);
  h[6] = (h[6]! & 0x0f) | 0x50;
  h[8] = (h[8]! & 0x3f) | 0x80;
  const x = [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
