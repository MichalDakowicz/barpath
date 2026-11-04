import { NOTE_COLUMNS, noteFromRow, noteToRow, type ExerciseNote, type ExerciseNoteRow } from "@barpath/core";
import { createDocStore } from "./docs";

// Setup notes per exercise (seat height, grip, stance), synced like plans.

const store = createDocStore<ExerciseNote, ExerciseNoteRow>({
  table: "exercise_note",
  columns: NOTE_COLUMNS,
  fromRow: noteFromRow,
  toRow: noteToRow,
});

export const attachNotes = store.attach;
export const detachNotes = store.detach;

export const useNotes = store.use;
export const useNote = (exerciseId: string) => store.use().find((n) => n.id === exerciseId)?.note ?? "";

/** Save an exercise's note; an empty one deletes it. */
export function saveNote(exerciseId: string, text: string) {
  const note = text.trim();
  if (note) store.save([{ id: exerciseId, note, updatedAt: new Date().toISOString() }]);
  else if (store.get().some((n) => n.id === exerciseId)) store.remove(exerciseId);
}
