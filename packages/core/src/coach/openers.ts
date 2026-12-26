import { exerciseById, MAIN_LIFTS } from "../exercises";
import { daysAgo, kg } from "../format";
import { planDay, type Plan } from "../plan";
import type { LoggedSet } from "../pr";
import { summarize } from "../progress";
import type { CoachChange } from "./client";
import { isNewPlan } from "./planChange";

// What the lifter can tap instead of writing: by rule from their own data, never from the model.

const MAX_OPENERS = 4;
const RECENT_PR_DAYS = 7;
/** A lift trained this often in this many days without a record has not moved. */
const STUCK_DAYS = 28;
const STUCK_SESSIONS = 3;

const shortName = (id: string) => exerciseById(id)?.short ?? id;

/** Three or four first messages for an empty chat, the most pressing ones first. */
export function chatOpeners({ plan, sets }: { plan: Plan | undefined; sets: readonly LoggedSet[] }, now = new Date()): string[] {
  const at = now.getTime();
  const lifts = summarize([...sets]);
  const today = now.toDateString();
  const trainedToday = lifts.some((l) => l.sets.some((s) => new Date(s.at).toDateString() === today));

  const out: string[] = [];
  if (!plan) out.push("Build me a plan");
  if (trainedToday) out.push("How did today go?");
  else if (plan && planDay(plan, [], now)?.training) out.push("What's on the bar today?");

  const pr = lifts
    .flatMap((l) => (l.lastPr && l.lastPr.set.weight > 0 && daysAgo(l.lastPr.set.at, at) <= RECENT_PR_DAYS ? [l.lastPr.set] : []))
    .reduce<LoggedSet | null>((a, s) => (a && a.at >= s.at ? a : s), null);
  if (pr) out.push(`I just hit ${kg(pr.weight)} kg × ${pr.reps} on ${shortName(pr.exerciseId)}. What's next?`);

  const stuck = lifts
    .filter((l) => MAIN_LIFTS.includes(l.exerciseId) && l.lastPr && daysAgo(l.lastPr.set.at, at) > STUCK_DAYS)
    .filter((l) => new Set(l.sets.filter((s) => daysAgo(s.at, at) <= STUCK_DAYS).map((s) => new Date(s.at).toDateString())).size >= STUCK_SESSIONS)
    .sort((a, b) => a.lastPr!.set.at.localeCompare(b.lastPr!.set.at))[0];
  if (stuck) out.push(`My ${shortName(stuck.exerciseId)} is stuck. What do I change?`);

  const general = lifts.length ? ["Which lift needs the most work?", "Am I doing enough sets a week?"] : ["How do I find my max?", "How many days a week should I train?"];
  if (plan) general.push("Look over my plan");
  return [...out, ...general].slice(0, MAX_OPENERS);
}

/** Up to three answers to a plan the coach has just put forward, or to what the lifter did with it. */
export function suggestedReplies(change: CoachChange | undefined, now = new Date()): string[] {
  if (!change || change.kind !== "plan" || daysAgo(change.updatedAt, now.getTime()) >= 1) return [];
  const isNew = isNewPlan(change);
  switch (change.status) {
    case "proposed":
      return isNew ? ["Talk me through it", "Swap an exercise", "Make it shorter"] : ["Why this change?", "Suggest something else"];
    case "applied":
      return isNew ? ["What do I start with?", "How will I know it's working?"] : ["What changes next session?"];
    case "rejected":
      return ["Suggest something else"];
    default:
      return [];
  }
}
