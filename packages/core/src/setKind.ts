import type { Accent } from "./theme";

// Set types, as in most gym apps: warm-up and cool-down sets are logged but kept out of
// records; failure and drop sets are work sets with a marker.

export type SetKind = "warmup" | "normal" | "failure" | "drop" | "cooldown";

export interface SetKindInfo {
  kind: SetKind;
  /** Shown in the set column instead of the number; null for normal sets. */
  letter: string | null;
  name: string;
  accent: Accent | null;
}

export const SET_KINDS: SetKindInfo[] = [
  { kind: "warmup", letter: "W", name: "Warm-up set", accent: "yellow" },
  { kind: "normal", letter: null, name: "Normal set", accent: null },
  { kind: "failure", letter: "F", name: "Failure set", accent: "red" },
  { kind: "drop", letter: "D", name: "Drop set", accent: "blue" },
  { kind: "cooldown", letter: "C", name: "Cool-down set", accent: "green" },
];

export const setKindInfo = (kind: SetKind | undefined) => SET_KINDS.find((k) => k.kind === (kind ?? "normal"))!;

/** Warm-ups, cool-downs and skipped sets don't count toward PRs, e1RM or volume. */
export const isWorkSet = (s: { kind?: SetKind; skipped?: boolean }) => s.kind !== "warmup" && s.kind !== "cooldown" && !s.skipped;

/** What the set column shows for each set: normal sets numbered 1, 2, 3…, the rest by letter. */
export function setLabels(sets: readonly { kind?: SetKind }[]): string[] {
  let n = 0;
  return sets.map((s) => setKindInfo(s.kind).letter ?? String(++n));
}

/** The number a set would get as a normal set at this position, for the type sheet's "1" row. */
export const normalNumber = (labels: readonly string[], index: number) => String(labels.slice(0, index).filter((l) => /\d/.test(l)).length + 1);

/** "Set 2", or the type's name for the lettered sets: "Warm-up set". */
export const setName = (label: string, kind: SetKind | undefined) => (setKindInfo(kind).letter ? setKindInfo(kind).name : `Set ${label}`);
