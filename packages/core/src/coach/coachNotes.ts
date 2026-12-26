import { dayLabel } from "../format";
import type { CoachBackend } from "./client";
import { openStopSigns } from "./healthNote";

// "What the coach remembers" on Profile: the lifter reads and deletes the coach's notes there.

/** A `coach_note` row, also as the export carries it. */
export interface CoachNote {
  id: string;
  note: string;
  created_at: string;
}

export const COACH_NOTE_COLUMNS = "id, note, created_at";

export const COACH_NOTES_COPY = {
  title: "What the coach remembers",
  intro: "Notes the coach keeps about you. Delete any that are wrong or out of date.",
  loading: "Loading the notes…",
  empty: "Nothing yet. The coach saves a note when you tell it something worth keeping, like an old injury.",
  loadFailed: "Couldn't load the notes. Check your connection and try again.",
  deleteTitle: "Delete this note?",
  deleteFailed: "Couldn't delete it. Check your connection and try again.",
  open: "Open stop sign",
  openText: "The coach makes no plans until you tell it that a doctor cleared you.",
} as const;

export function createCoachNotes(db: Pick<CoachBackend, "from">) {
  return {
    /** Newest first, the order `openStopSigns` needs. */
    async list(): Promise<CoachNote[]> {
      const { data, error } = await db.from("coach_note").select(COACH_NOTE_COLUMNS).order("created_at", { ascending: false });
      if (error) throw error;
      return data as CoachNote[];
    },
    /** A note that is already gone counts as deleted. */
    async remove(id: string): Promise<void> {
      const { error } = await db.from("coach_note").delete().eq("id", id);
      if (error) throw error;
    },
  };
}

export interface CoachNoteView extends CoachNote {
  /** "Thu, 26 Nov 2026" */
  day: string;
  /** A stop sign nobody has cleared. */
  open: boolean;
  /** What deleting this note does, for the confirmation. */
  deleteText: string;
}

/** The notes as the list shows them. `notes` come newest first. */
export function coachNoteViews(notes: readonly CoachNote[]): CoachNoteView[] {
  const open = openStopSigns(notes);
  return notes.map((n) => ({ ...n, day: dayLabel(n.created_at), open: open.includes(n), deleteText: deleteText(n) }));

  function deleteText(n: CoachNote): string {
    const left = openStopSigns(notes.filter((x) => x !== n));
    const back = left.filter((x) => !open.includes(x));
    const also = "It can't be undone.";
    if (back.length) return `This note cleared ${back.map((x) => `“${x.note}”`).join(" and ")}. Without it, ${back.length > 1 ? "those stop signs are" : "that stop sign is"} open again, and the coach makes no plans until you tell it that a doctor cleared you. ${also}`;
    if (!open.includes(n)) return also;
    return `${left.length ? "This stop sign stops counting, but another one is still open, so the coach still makes no plans." : "This stop sign stops counting, and the coach can make plans for you again."} ${also}`;
  }
}
