// A stop sign the lifter reported outlives the chat as an ordinary coach note that starts with its
// kind and date. A later "Cleared" note ends it.

export const HEALTH_NOTES = { stop_sign: "Stop sign", cleared: "Cleared" } as const;
export type HealthNoteKind = keyof typeof HEALTH_NOTES;

export const isHealthNoteKind = (v: unknown): v is HealthNoteKind => typeof v === "string" && Object.hasOwn(HEALTH_NOTES, v);

/** `day` is YYYY-MM-DD. */
export const healthNote = (kind: HealthNoteKind, day: string, text: string): string => `${HEALTH_NOTES[kind]} (${day}): ${text}`;

/** The stop signs nobody has cleared yet. `notes` come newest first. */
export function openStopSigns<T extends { note: string }>(notes: readonly T[]): T[] {
  const cleared = notes.findIndex((n) => n.note.startsWith(`${HEALTH_NOTES.cleared} (`));
  return (cleared < 0 ? notes : notes.slice(0, cleared)).filter((n) => n.note.startsWith(`${HEALTH_NOTES.stop_sign} (`));
}
