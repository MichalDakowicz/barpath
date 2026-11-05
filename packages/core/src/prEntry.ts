import { exerciseById } from "./exercises";
import { loadOf, MAX_PLATES_PER_SIDE } from "./plates";
import type { LoggedSet } from "./pr";
import type { EffortScale } from "./profile";
import { prsOf, prText } from "./progress";
import { rirToRpe } from "./workout";

// A lift logged on its own, outside a workout: a max test, a gym PR, or one from before Barpath.

export interface PrEntryInput {
  exerciseId: string;
  /** Ignored when plates are given: the bar plus the plates is the weight. */
  weight: number | undefined;
  reps: number | undefined;
  /** In the user's scale: RPE 5–10 or RIR 0–5. Optional. */
  effort?: number;
  scale: EffortScale;
  /** Local calendar day, YYYY-MM-DD. */
  day: string;
  bodyweight?: number;
  videoUrl?: string;
  /** Plates per side; only for barbell lifts. */
  plates?: number[];
  /** Bar weight for the plates, kg. */
  bar?: number;
  /** Time of the set being edited; kept while its day stays the same. */
  keepAt?: string;
}

export type PrEntryResult = { ok: true; set: LoggedSet } | { ok: false; error: string };

const pad = (n: number) => String(n).padStart(2, "0");

/** YYYY-MM-DD of a moment in local time. */
export const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function parseDay(day: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day.trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  return localDay(d) === day.trim() ? d : null;
}

/** Checks the form and builds the set. Today gets the current time; an earlier day gets local noon. */
export function prEntry(input: PrEntryInput, now = new Date()): PrEntryResult {
  const ex = exerciseById(input.exerciseId);
  if (!ex) return { ok: false, error: "Pick a lift." };
  const plates = ex.barbell && input.plates?.length ? [...input.plates].sort((a, b) => b - a) : undefined;
  if (plates && plates.length > MAX_PLATES_PER_SIDE) return { ok: false, error: `At most ${MAX_PLATES_PER_SIDE} plates per side.` };
  const weight = plates ? loadOf(plates, input.bar ?? 20) : input.weight;
  const { reps, effort, bodyweight } = input;
  if (weight === undefined || !(weight > 0) || weight > 1000) return { ok: false, error: "Enter the weight in kg." };
  if (reps === undefined || !Number.isInteger(reps) || reps < 1 || reps > 30) return { ok: false, error: "Reps must be a whole number from 1 to 30." };

  let rpe: number | undefined;
  if (effort !== undefined) {
    const ok = input.scale === "rir" ? effort >= 0 && effort <= 5 : effort >= 5 && effort <= 10;
    if (!ok || (effort * 2) % 1 !== 0) {
      return { ok: false, error: input.scale === "rir" ? "RIR goes from 0 to 5." : "RPE goes from 5 to 10, in halves." };
    }
    rpe = input.scale === "rir" ? rirToRpe(effort) : effort;
  }

  if (bodyweight !== undefined && !(bodyweight >= 20 && bodyweight <= 400)) return { ok: false, error: "Bodyweight should be between 20 and 400 kg." };
  const videoUrl = input.videoUrl?.trim() || undefined;
  if (videoUrl !== undefined && !isLink(videoUrl)) return { ok: false, error: "The video link should start with https://." };

  const date = parseDay(input.day);
  if (!date) return { ok: false, error: "Pick a valid date." };
  const today = localDay(now);
  if (input.day > today) return { ok: false, error: "The date can't be in the future." };

  const at =
    input.keepAt && localDay(new Date(input.keepAt)) === input.day ? input.keepAt : input.day === today ? now.toISOString() : date.toISOString();
  return {
    ok: true,
    set: {
      exerciseId: input.exerciseId,
      weight,
      reps,
      at,
      ...(rpe === undefined ? {} : { rpe }),
      ...(bodyweight === undefined ? {} : { bodyweight }),
      ...(videoUrl ? { videoUrl } : {}),
      ...(plates ? { plates } : {}),
    },
  };
}

function isLink(text: string): boolean {
  if (text.length > 500 || !/^https?:\/\//i.test(text)) return false;
  try {
    return new URL(text).hostname.includes(".");
  } catch {
    return false;
  }
}

export type PrOutcome = { kind: "pr"; lines: string[] } | { kind: "none" };

/** What a logged set did against the sets done before it: the records it holds, or none. */
export function prOutcome(history: readonly LoggedSet[], set: LoggedSet): PrOutcome {
  const records = prsOf(history, set);
  return records.length ? { kind: "pr", lines: records.map(prText) } : { kind: "none" };
}

/** The PR form's text fields, filled from a logged set for editing (or blank for a new one). */
export interface PrDraft {
  exerciseId: string;
  weight: string;
  reps: string;
  effort: string;
  day: string;
  bodyweight: string;
  video: string;
  plates: number[];
}

export function prDraft(set: LoggedSet | null, lift: string, scale: EffortScale, now = new Date()): PrDraft {
  if (!set) return { exerciseId: lift, weight: "", reps: "1", effort: "", day: localDay(now), bodyweight: "", video: "", plates: [] };
  return {
    exerciseId: set.exerciseId,
    weight: String(set.weight),
    reps: String(set.reps),
    effort: set.rpe === undefined ? "" : String(scale === "rir" ? 10 - set.rpe : set.rpe),
    day: localDay(new Date(set.at)),
    bodyweight: set.bodyweight === undefined ? "" : String(set.bodyweight),
    video: set.videoUrl ?? "",
    plates: set.plates ?? [],
  };
}
