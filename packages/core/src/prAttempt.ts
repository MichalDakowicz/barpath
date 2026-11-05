import { plateMath, platesFor, stepLoad, type PlateStock } from "./plates";
import { bestE1rm, repMaxes, type LoggedSet } from "./pr";
import { isWorkSet } from "./setKind";
import { localDay } from "./prEntry";
import { warmupSets } from "./warmup";

// "Is today a good day to try a PR?" Sleep and recovery decide the verdict; the plan is the
// classic max day: an opener, a heavy second, and the PR attempt only if the second moved well.

/** Calendar days between two moments, in local time. */
const dayGap = (from: string, now: number) => Math.round((Date.parse(localDay(new Date(now))) - Date.parse(localDay(new Date(from)))) / 864e5);

export type PrVerdict = "go" | "careful" | "wait";

export interface PrReadinessInput {
  /** Hours slept last night. */
  sleepHours?: number;
  /** A watch's sleep score, 0–100. */
  sleepScore?: number;
  /** The lift's logged sets, to see when it was last trained. */
  sets: readonly LoggedSet[];
}

export interface PrReadiness {
  verdict: PrVerdict;
  /** Why, worst first. */
  reasons: { level: PrVerdict; text: string }[];
}

const RANK: Record<PrVerdict, number> = { go: 0, careful: 1, wait: 2 };

/** Accepted input ranges; anything outside is treated as a typo and ignored. */
export const SLEEP_HOURS_MAX = 16;
export const SLEEP_SCORE_MAX = 100;

type Reason = PrReadiness["reasons"][number];

/** Hours slept, judged both ways: too little costs top-end strength, a lot often means you're run down. */
function sleepHoursReason(h: number): Reason {
  if (h < 6) return { level: "wait", text: `${h} h of sleep: under 6 h, top-end strength drops. Train normally and test another day.` };
  if (h < 7) return { level: "careful", text: `${h} h of sleep is a bit short. Go by how the warm-ups move.` };
  if (h <= 9) return { level: "go", text: `${h} h of sleep. Well rested.` };
  if (h <= 10.5) return { level: "careful", text: `${h} h is more than most people need. Long nights often leave you groggy or mean you're run down. Judge by the warm-ups.` };
  return { level: "wait", text: `${h} h is a lot. Oversleeping usually means you're fighting something off, even with a good score. Train normally and test another day.` };
}

function sleepScoreReason(score: number): Reason {
  if (score < 60) return { level: "wait", text: `Sleep score ${score}: poor night. Save the attempt.` };
  if (score < 80) return { level: "careful", text: `Sleep score ${score}: fair, not great.` };
  return { level: "go", text: `Sleep score ${score}: good.` };
}

/** Rest since the lift was last trained and since the last heavy single or double. */
function recoveryReasons(sets: readonly LoggedSet[], now: number): Reason[] {
  const work = [...sets].filter(isWorkSet).sort((a, b) => b.at.localeCompare(a.at));
  const last = work[0];
  if (!last) return [];
  const out: Reason[] = [];
  const days = dayGap(last.at, now);
  if (days < 2) out.push({ level: "careful", text: `You trained this lift ${days === 0 ? "today" : "yesterday"}. Give it 2–3 days before a max.` });
  else if (days >= 21) out.push({ level: "careful", text: `You haven't trained this lift in ${days} days. A couple of normal sessions first will make the attempt count.` });

  const e1rm = bestE1rm([...sets]) ?? 0;
  const heavy = work.find((s) => s.reps <= 2 && s.weight >= e1rm * 0.92 && dayGap(s.at, now) < 7);
  if (heavy && dayGap(heavy.at, now) >= 2) {
    out.push({ level: "careful", text: `You already went heavy ${dayGap(heavy.at, now)} days ago (${heavy.weight} kg × ${heavy.reps}). Leave about a week between max attempts.` });
  }
  return out;
}

export function prReadiness({ sleepHours, sleepScore, sets }: PrReadinessInput, now = Date.now()): PrReadiness {
  const reasons: Reason[] = [];
  const hours = sleepHours !== undefined && sleepHours >= 0 && sleepHours <= SLEEP_HOURS_MAX ? sleepHours : undefined;
  const score = sleepScore !== undefined && sleepScore >= 0 && sleepScore <= SLEEP_SCORE_MAX ? sleepScore : undefined;

  if (sleepHours !== undefined && hours === undefined) reasons.push({ level: "careful", text: `Hours slept should be between 0 and ${SLEEP_HOURS_MAX}.` });
  if (sleepScore !== undefined && score === undefined) reasons.push({ level: "careful", text: `Sleep score goes from 0 to ${SLEEP_SCORE_MAX}.` });
  if (hours === undefined && score === undefined) reasons.push({ level: "careful", text: "Add last night's sleep to get a real answer." });
  if (hours !== undefined) reasons.push(sleepHoursReason(hours));
  if (score !== undefined) reasons.push(sleepScoreReason(score));
  reasons.push(...recoveryReasons(sets, now));

  reasons.sort((a, b) => RANK[b.level] - RANK[a.level]);
  const verdict = reasons.reduce<PrVerdict>((v, r) => (RANK[r.level] > RANK[v] ? r.level : v), "go");
  return { verdict, reasons };
}

export interface Attempt {
  name: string;
  weight: number;
  /** Per side, heaviest first; empty for lifts without a barbell. */
  plates: number[];
}

export interface MaxDayPlan {
  warmups: { weight: number; reps: number }[];
  attempts: Attempt[];
}

/**
 * Opener ~91% and second ~98% of the e1RM, rounded down to the plates; the third is the PR:
 * the next loadable weight above both the best single and the second.
 */
export function maxDayPlan(sets: readonly LoggedSet[], bar: number, stock: readonly PlateStock[], barbell = true): MaxDayPlan | null {
  const e1rm = bestE1rm([...sets]);
  if (!e1rm) return null;
  const load = (w: number) => (barbell ? plateMath(w, bar, stock).total : Math.round(w * 2) / 2);
  const opener = load(e1rm * 0.91);
  const second = Math.max(load(e1rm * 0.98), barbell ? stepLoad(opener, 1, bar, stock) : opener + 2.5);
  const floor = Math.max(repMaxes([...sets]).get(1) ?? 0, second);
  const third = barbell ? stepLoad(floor, 1, bar, stock) : floor + 2.5;
  const plates = (w: number) => (barbell ? (platesFor(w, bar, stock) ?? plateMath(w, bar, stock)).perSide : []);
  return {
    warmups: barbell ? warmupSets(opener, bar, stock).map((s) => ({ weight: s.weight ?? bar, reps: s.reps })) : [],
    attempts: [
      { name: "Opener", weight: opener, plates: plates(opener) },
      { name: "Second", weight: second, plates: plates(second) },
      { name: "PR attempt", weight: third, plates: plates(third) },
    ],
  };
}

export const PR_VERDICT_TITLE: Record<PrVerdict, string> = {
  go: "Good day for a PR",
  careful: "Maybe. Keep the PR attempt optional",
  wait: "Not today",
};

/** When a max attempt makes sense, shown with the plan. */
export const PR_GUIDE = [
  "After an easier week or a deload, not at the end of a hard block.",
  "2–3 days after you last trained the lift heavy.",
  "Two decent nights in a row: 7 h or more.",
  "Not sick, not sore, fed, and in your usual gym with your usual gear.",
  "First thing in the session, after the warm-ups. Rest 3–5 min between attempts.",
  "Only take the PR attempt if the second felt RPE 8.5 or easier. A missed attempt costs more than it teaches.",
];
