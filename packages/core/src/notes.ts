// Per-exercise setup notes (seat height, grip, stance): one per exercise, keyed by its id.

export interface ExerciseNote {
  /** The exercise id; a user has at most one note per exercise. */
  id: string;
  note: string;
  updatedAt: string;
}

/** `exercise_note` as Supabase returns it. */
export interface ExerciseNoteRow {
  id: string;
  note: string;
  updated_at: string;
}

export const NOTE_COLUMNS = "id, note, updated_at";
export const NOTE_MAX = 280;

export const noteFromRow = (r: ExerciseNoteRow): ExerciseNote => ({ id: r.id, note: r.note, updatedAt: r.updated_at });
export const noteToRow = (n: ExerciseNote) => ({ id: n.id, note: n.note });
