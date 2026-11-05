import type { Exercise } from "./exercises";

// Like / dislike / avoid per exercise. Liked lifts come first in pickers, avoided ones last and
// marked; the coach (later) never programs an avoided one.

export type PrefKind = "like" | "dislike" | "avoid";

export const PREF_KINDS: { id: PrefKind; label: string; mark: string }[] = [
  { id: "like", label: "Like", mark: "♥" },
  { id: "dislike", label: "Dislike", mark: "✕" },
  { id: "avoid", label: "Avoid", mark: "⚠" },
];

export interface ExercisePref {
  /** The exercise id. */
  id: string;
  pref: PrefKind;
  updatedAt: string;
}

export interface ExercisePrefRow {
  id: string;
  pref: PrefKind;
  updated_at: string;
}

export const PREF_COLUMNS = "id, pref, updated_at";
export const prefFromRow = (r: ExercisePrefRow): ExercisePref => ({ id: r.id, pref: r.pref, updatedAt: r.updated_at });
export const prefToRow = (p: ExercisePref) => ({ id: p.id, pref: p.pref });

export const prefOf = (prefs: readonly ExercisePref[], exerciseId: string) => prefs.find((p) => p.id === exerciseId)?.pref;

const ORDER: Record<PrefKind | "none", number> = { like: 0, none: 1, dislike: 2, avoid: 3 };

/** Liked first, avoided last; otherwise keeps the given order (search rank). */
export function byPref<E extends Exercise>(list: readonly E[], prefs: readonly ExercisePref[]): E[] {
  const rank = (e: E) => ORDER[prefOf(prefs, e.id) ?? "none"];
  return list
    .map((e, i) => ({ e, i }))
    .sort((a, b) => rank(a.e) - rank(b.e) || a.i - b.i)
    .map((x) => x.e);
}
