import { cyclePosition, weekStart, type BlockKind, type PlanBlock } from "./blocks";
import { isMainLift } from "./coach/generate";
import type { SessionFeedback } from "./feedback";
import { landmarksFor, type LandmarkOverride } from "./landmarks";
import { MUSCLE_LABEL, MUSCLES, type Muscle } from "./muscles";
import type { Plan, PlanSession, Workout } from "./plan";
import type { Profile } from "./profile";
import { addSet, cloneSessions, halveSets, removeSet, restoreSets, type Allowed } from "./adjustSets";
import { plannedVolume } from "./volume";

// Weekly set adjustments, by rules and not by the model: last week's feedback decides, per muscle,
// whether to add or drop hard sets. Accessories change in every plan; main lifts only in a Size
// plan (a strength or hybrid plan's main lifts keep their block prescription). The result is a
// proposal: the plan's sessions with the sets changed, which the lifter accepts, rejects or undoes.

export interface SetChange {
  muscle: Muscle;
  /** Hard sets per week actually added or removed. */
  delta: number;
  reason: string;
}

export interface WeeklyAdjustment {
  /** Local date of the Monday of the week the feedback is from: one proposal per week. */
  week: string;
  changes: SetChange[];
  deload: boolean;
  /** The plan's sessions with the changes applied. */
  sessions: PlanSession[];
  summary: string;
}

/** The mesocycle of a Size plan that has no blocks of its own: five weeks of ramp, then a deload. */
export const SIZE_CYCLE: readonly PlanBlock[] = [
  { id: "size-ramp", kind: "accumulation", weeks: 5 },
  { id: "size-deload", kind: "deload", weeks: 1 },
];

export interface AdjustInput {
  plan: Plan;
  workouts: readonly Workout[];
  feedback: readonly SessionFeedback[];
  landmarks: readonly LandmarkOverride[];
  profile: Pick<Profile, "goal" | "experience">;
  /** The latest applied deload (see lastDeload); once its week is over, a restore proposal comes first. */
  lastDeload?: { before: readonly PlanSession[]; appliedAt: string } | null;
  now?: Date;
}

// A deload proposal is recognised by its summary, so the change_log row keeps the plain sessions
// shape that accept and undo rely on.
export const DELOAD_SUMMARY_PREFIX = "Deload week,";
export const RESTORE_SUMMARY_PREFIX = "Deload done";
export const SETS_SUMMARY_PREFIX = "Sets a week,";

/** Whether a change_log summary was written by weeklyAdjustment (and not by the coach chat). */
export const isAdjustmentSummary = (summary: string) => [SETS_SUMMARY_PREFIX, DELOAD_SUMMARY_PREFIX, RESTORE_SUMMARY_PREFIX].some((p) => summary.startsWith(p));

/** A change_log row as far as lastDeload needs it (CoachChange fits). */
export interface LoggedChange {
  kind: string;
  status: string;
  summary: string;
  before: unknown;
  at: string;
}

/**
 * The most recent applied deload whose restore has not been applied yet, from the lifter's
 * change log in any order; null when there is none.
 */
export function lastDeload(changes: readonly LoggedChange[]): { before: PlanSession[]; appliedAt: string } | null {
  const plan = changes.filter((c) => c.kind === "plan" && c.status === "applied").sort((a, b) => b.at.localeCompare(a.at));
  const hit = plan.find((c) => c.summary.startsWith(DELOAD_SUMMARY_PREFIX) || c.summary.startsWith(RESTORE_SUMMARY_PREFIX));
  return hit?.summary.startsWith(DELOAD_SUMMARY_PREFIX) && Array.isArray(hit.before) ? { before: hit.before as PlanSession[], appliedAt: hit.at } : null;
}

const DAY_MS = 86_400_000;
const ymd = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

interface Verdict {
  delta: number;
  reason: string;
  strained: boolean;
}

/** The worst workload and soreness, and the average pump, over the week's rows for one muscle (-1: not answered). */
function verdict(rows: readonly SessionFeedback[]): Verdict {
  const worst = (pick: (f: SessionFeedback) => number | undefined) => Math.max(-1, ...rows.map((f) => pick(f) ?? -1));
  const workload = worst((f) => f.workload);
  const soreness = worst((f) => f.soreness);
  const pumps = rows.flatMap((f): number[] => (f.pump === undefined ? [] : [f.pump]));
  const pump = pumps.length ? Math.round(pumps.reduce((a, b) => a + b, 0) / pumps.length) : -1;
  const sore = soreness === 2;
  const tooMuch = workload === 2;
  if (sore || tooMuch) return { delta: -1, strained: true, reason: sore && tooMuch ? "still sore and the workload was too much" : sore ? "still sore" : "the workload was too much" };
  if (pump === 0 && workload === 0) return { delta: 2, strained: false, reason: "low pump and an easy workload" };
  if (pump >= 0 && pump <= 1 && workload >= 0 && workload <= 1) return { delta: 1, strained: false, reason: "pump and workload were fine and you recovered" };
  return { delta: 0, strained: false, reason: "no change needed" };
}

/** Whether the last two sessions with an overall answer both went worse than expected. */
function slumping(workouts: readonly Workout[], feedback: readonly SessionFeedback[]): boolean {
  const performance = (w: Workout) => feedback.find((f) => f.workoutId === w.id && f.muscle === "overall")?.performance;
  const recent = workouts
    .filter((w) => performance(w) !== undefined)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .slice(0, 2);
  return recent.length === 2 && recent.every((w) => performance(w) === 0);
}

/** The kind of week a Size plan is in, and how far along (0 to 1) within its block. */
function sizeWeek(plan: Plan, workouts: readonly Workout[], now: Date): { kind: BlockKind; progress: number } | null {
  const at = cyclePosition({ ...plan, blocks: plan.blocks?.length ? plan.blocks : [...SIZE_CYCLE] }, workouts, now);
  return at && { kind: at.block.kind, progress: at.weeks > 1 ? at.week / (at.weeks - 1) : 0 };
}

/** Back to the pre-deload set counts once the deload's calendar week (or seven days) is over; null before that or when nothing differs. */
function restoreProposal(input: AdjustInput, now: Date, thisWeek: number, lastWeek: number): WeeklyAdjustment | null {
  const d = input.lastDeload;
  if (!d) return null;
  const applied = Date.parse(d.appliedAt);
  if (thisWeek <= weekStart(new Date(applied)) && now.getTime() - applied < 7 * DAY_MS) return null;
  const before = plannedVolume(input.plan.sessions);
  const sessions = cloneSessions(input.plan.sessions);
  restoreSets(sessions, d.before);
  const after = plannedVolume(sessions);
  const changes: SetChange[] = MUSCLES.flatMap((m) => ((after[m] ?? 0) - (before[m] ?? 0) > 0 ? [{ muscle: m, delta: (after[m] ?? 0) - (before[m] ?? 0), reason: "deload week is over" }] : []));
  if (!changes.length) return null;
  const list = changes.map((c) => `${MUSCLE_LABEL[c.muscle]} +${c.delta}`).join(", ");
  return { week: ymd(lastWeek), changes, deload: false, sessions, summary: `${RESTORE_SUMMARY_PREFIX}: back to your normal sets (${list}).` };
}

/**
 * Proposes next week's set changes from last week's feedback, or null when there was no feedback
 * for this plan's sessions or nothing needs to change.
 *
 * Per muscle: still sore or too much work, one set fewer; low pump and easy work, two more; pump
 * OK or low and work about right, one more; otherwise none. Weekly sets stay between the lifter's
 * MEV and MRV (a plan already outside them is never pushed further out). A deload, halving the
 * sets, comes when most trained muscles were strained, when the last two sessions went worse than
 * expected, or, in a Size plan, when the mesocycle says so. A Size plan's growth follows its ramp
 * from MEV to MRV while feedback is positive; feedback of no change holds it and a strained one reverses it. The Size mesocycle is the
 * plan's blocks, or SIZE_CYCLE; it moves like a block cycle (calendar weeks with finished workouts).
 */
export function weeklyAdjustment(input: AdjustInput): WeeklyAdjustment | null {
  const { plan, profile } = input;
  const now = input.now ?? new Date();
  const thisWeek = weekStart(now);
  const lastWeek = weekStart(new Date(thisWeek - 3 * DAY_MS));
  const restore = restoreProposal(input, now, thisWeek, lastWeek);
  if (restore) return restore;
  const mine = input.workouts.filter((w) => w.planId === plan.id && w.endedAt);
  const ids = new Set(mine.filter((w) => Date.parse(w.startedAt) >= lastWeek && Date.parse(w.startedAt) < thisWeek).map((w) => w.id));
  const rows = input.feedback.filter((f) => ids.has(f.workoutId) && f.muscle !== "overall");
  if (!rows.length) return null;

  const size = profile.goal === "hypertrophy";
  const allowed: Allowed = (id) => size || !isMainLift(id);
  const marks = landmarksFor(profile.experience, input.landmarks);
  const before = plannedVolume(plan.sessions);
  const verdicts = new Map<Muscle, Verdict>();
  for (const m of MUSCLES) {
    const own = rows.filter((f) => f.muscle === m);
    if (own.length && before[m]) verdicts.set(m, verdict(own));
  }

  const week = size ? sizeWeek(plan, mine, now) : null;
  const strained = [...verdicts.values()].filter((v) => v.strained).length;
  const early = (verdicts.size >= 2 && strained * 2 > verdicts.size) || slumping(mine, input.feedback);
  const deload = early || week?.kind === "deload";
  const sessions = cloneSessions(plan.sessions);
  const why = new Map<Muscle, string>();

  if (deload) {
    if (!halveSets(sessions, allowed)) return null;
    for (const m of MUSCLES) why.set(m, early ? "deload: recovery is running behind" : "scheduled deload");
  } else {
    for (const [m, v] of verdicts) {
      const planned = before[m]!;
      const { mev, mrv } = marks[m];
      const ramp = size && v.delta > 0 && week?.kind === "accumulation" ? week : null;
      let delta = ramp ? Math.max(0, Math.round(mev + (mrv - mev) * ramp.progress) - planned) : v.delta;
      // Never cut below MEV or add past MRV, but a plan already outside them isn't pulled the other way.
      delta = delta < 0 ? Math.max(delta, Math.min(planned, mev) - planned) : Math.min(delta, Math.max(planned, mrv) - planned);
      const step = delta < 0 ? removeSet : addSet;
      for (let i = 0; i < Math.abs(delta); i++) if (!step(sessions, m, allowed)) break;
      why.set(m, ramp ? `${v.reason}; following the ramp from ${mev} toward ${mrv} sets a week` : v.reason);
    }
  }

  const after = plannedVolume(sessions);
  const changes: SetChange[] = MUSCLES.flatMap((m) => {
    const delta = (after[m] ?? 0) - (before[m] ?? 0);
    return delta ? [{ muscle: m, delta, reason: why.get(m) ?? "knock-on from an exercise that trains several muscles" }] : [];
  });
  if (!changes.length) return null;
  const list = changes.map((c) => `${MUSCLE_LABEL[c.muscle]} ${c.delta > 0 ? "+" : "−"}${Math.abs(c.delta)}`).join(", ");
  const summary = deload
    ? `${DELOAD_SUMMARY_PREFIX} sets a week: ${list}. ${early ? "Recovery looked behind last week." : "Planned deload."}`
    : `${SETS_SUMMARY_PREFIX} from last week's feedback: ${list}.`;
  return { week: ymd(lastWeek), changes, deload, sessions, summary };
}

/** The `change_log` row for a proposal, in the shape coach plan changes use (accepted and undone the same way). */
export const adjustmentProposal = (plan: Plan, a: WeeklyAdjustment) => ({
  kind: "plan" as const,
  status: "proposed" as const,
  summary: a.summary,
  plan_id: plan.id,
  before: plan.sessions,
  after: a.sessions,
});
