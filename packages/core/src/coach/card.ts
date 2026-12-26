import { DELOAD_SUMMARY_PREFIX, displaySummary, isAdjustmentSummary } from "../adjust";
import { BLOCK_LABEL, cycleWeeks, type BlockKind } from "../blocks";
import { exerciseById } from "../exercises";
import type { PlanExercise, PlanSession } from "../plan";
import { WEEKDAYS } from "../planEdit";
import { restFor } from "../rest";
import { newPlanOf, sessionsOf, type NewPlanDraft } from "./change";
import type { CoachChange } from "./client";
import { diffSessions, setsText, type DiffLine } from "./diff";
import { isNewPlan } from "./planChange";

// The words and numbers on a change's card, the same on web and phone.

/** What kind of change it is. */
export function changeLabel(c: CoachChange): string {
  if (c.kind === "profile") return "Profile change";
  if (isNewPlan(c)) return "New plan";
  if (c.summary.startsWith(DELOAD_SUMMARY_PREFIX)) return "Deload week";
  return isAdjustmentSummary(c.summary) ? "Weekly sets" : "Plan change";
}

/** What the change is called: a new plan by its name, anything else by its summary. */
export function changeName(c: CoachChange): string {
  const draft = isNewPlan(c) ? newPlanOf(c.after) : null;
  const name = draft?.name ?? displaySummary(c.summary).replace(/^Profile: /, "");
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** The one word a settled change folds to. */
export const changeState = (c: CoachChange): string => ({ proposed: "Waiting", applied: c.kind === "profile" ? "Saved" : "Accepted", rejected: "Turned down", undone: "Undone" })[c.status];

export const acceptLabel = (c: CoachChange): string => (isNewPlan(c) ? "Use this plan" : "Apply change");

const WARM_UP_MIN = 9;
const SET_S = 40;

/** About how long a session takes, in minutes to the nearest 5: the warm-up, then every set with its rest. The planning guide counts the same way. */
export function sessionMinutes(session: PlanSession): number {
  const seconds = session.exercises.reduce((n, e) => n + e.sets.length * (restFor(e) + SET_S), 0);
  return Math.round((WARM_UP_MIN + seconds / 60) / 5) * 5;
}

export interface PlanCardDay {
  id: string;
  /** "Day 1": sessions follow each other and are not tied to a weekday. */
  tab: string;
  name: string;
  exercises: { name: string; sets: string }[];
  /** Where the weight comes from when the plan leaves it out for some lift. */
  weightNote: string | null;
}

export interface PlanCard {
  /** "Mon, Tue, Thu, Fri, up to 60 min a session". */
  schedule: string;
  days: PlanCardDay[];
  /** Weeks of the cycle, 0 without one. */
  weeks: number;
  blocks: { id: string; kind: BlockKind; label: string; weeks: number }[];
}

const needsWeight = (e: PlanExercise) => exerciseById(e.exerciseId)?.equipment !== "body only" && e.sets.some((x) => x.weight === undefined);

/** What the card of a new plan shows. */
export function planCard(draft: NewPlanDraft): PlanCard {
  const minutes = Math.max(...draft.sessions.map(sessionMinutes));
  const days = draft.trainingDays.length ? draft.trainingDays.map((d) => WEEKDAYS[d - 1]).join(", ") : `${draft.sessions.length} ${draft.sessions.length === 1 ? "session" : "sessions"}, any day`;
  return {
    schedule: `${days}, up to ${minutes} min a session`,
    days: draft.sessions.map((s, i) => ({
      id: s.id,
      tab: `Day ${i + 1}`,
      name: s.name,
      exercises: s.exercises.map((e) => ({ name: exerciseById(e.exerciseId)?.name ?? e.exerciseId, sets: setsText(e.sets) })),
      weightNote: s.exercises.some(needsWeight) ? "No weight on a lift: it starts from your last sets, or you find it in week 1." : null,
    })),
    weeks: cycleWeeks(draft.blocks),
    blocks: draft.blocks.map((b) => ({ id: b.id, kind: b.kind, label: BLOCK_LABEL[b.kind], weeks: b.weeks })),
  };
}

/** What a change does to the plan, session by session. Empty when only the order moves. */
export function changeGroups(c: CoachChange): { session: string; lines: DiffLine[] }[] {
  const groups: { session: string; lines: DiffLine[] }[] = [];
  for (const line of diffSessions(sessionsOf(c.before), sessionsOf(c.after))) {
    const last = groups.at(-1);
    if (last?.session === line.session) last.lines.push(line);
    else groups.push({ session: line.session, lines: [line] });
  }
  return groups;
}
