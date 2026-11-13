import { cyclePosition, weekStart, type BlockKind, type PlanBlock } from "./blocks";
import { EXERCISES } from "./exercises";
import type { SessionFeedback } from "./feedback";
import { landmarksFor, type LandmarkOverride } from "./landmarks";
import { MUSCLE_LABEL, MUSCLES, type Muscle } from "./muscles";
import type { Plan, PlanSession, Workout } from "./plan";
import type { Profile } from "./profile";
import { addSet, cloneSessions, halveSets, removeSet, restoreSets, type Allowed } from "./adjustSets";
import { plannedVolume } from "./volume";

// Weekly set adjustments, by rules and not by the model: last week's feedback decides, per muscle,
// whether to add or drop hard sets. A plan without blocks is in Size mode (every lift changes, sets
// ramp from MEV toward MRV over a mesocycle); a plan with blocks keeps its main lifts on the block
// prescription and only its accessories change. The result is a proposal: the plan's sessions with
// the sets changed, which the lifter accepts, rejects or undoes.

export interface SetChange {
  muscle: Muscle;
  /** Hard sets per week actually added or removed. */
  delta: number;
  reason: string;
}

export interface WeeklyAdjustment {
  /** Local date of the Monday of the week the feedback is from: one proposal per week (see alreadyProposed). */
  week: string;
  changes: SetChange[];
  deload: boolean;
  /** The plan's sessions with the changes applied. */
  sessions: PlanSession[];
  /** Ends with the week tag; show it through displaySummary. */
  summary: string;
}

/** The mesocycle of a plan without blocks: five weeks of ramp, then a deload. */
export const SIZE_CYCLE: readonly PlanBlock[] = [
  { id: "size-ramp", kind: "accumulation", weeks: 5 },
  { id: "size-deload", kind: "deload", weeks: 1 },
];

/** The most sets a muscle gains in a week while following the ramp. */
export const RAMP_STEP_MAX = 2;

// A proposal is recognised by its summary (prefix for the kind, tag for the week), so its
// change_log row keeps the plain sessions shape that accept and undo rely on.
export const DELOAD_SUMMARY_PREFIX = "Deload week,";
export const RESTORE_SUMMARY_PREFIX = "Deload done";
export const SETS_SUMMARY_PREFIX = "Sets a week,";
const SCHEDULED_MARK = "Planned deload.";

const weekTag = (week: string) => ` (week ${week})`;

/** The summary without its week tag, for display. */
export const displaySummary = (summary: string) => summary.replace(/ \(week \d{4}-\d{2}-\d{2}\)$/, "");

/** Whether a change_log summary was written by weeklyAdjustment (and not by the coach chat). */
export const isAdjustmentSummary = (summary: string) => [SETS_SUMMARY_PREFIX, DELOAD_SUMMARY_PREFIX, RESTORE_SUMMARY_PREFIX].some((p) => summary.startsWith(p));

/** A change_log row as far as the adjustment rules need it (CoachChange fits). */
export interface LoggedChange {
  kind: string;
  status: string;
  summary: string;
  planId: string | null;
  before: unknown;
  at: string;
  /** When the status last changed: the accept time of an applied change. */
  updatedAt?: string;
}

const planLog = (changes: readonly LoggedChange[], planId: string) =>
  changes.filter((c) => c.kind === "plan" && c.planId === planId && isAdjustmentSummary(c.summary)).sort((a, b) => b.at.localeCompare(a.at));

/** Whether this plan has a proposal for the feedback week, of any status (accepted, rejected or undone ones count). */
export const alreadyProposed = (changes: readonly LoggedChange[], planId: string, week: string) => planLog(changes, planId).some((c) => c.summary.endsWith(weekTag(week)));

export interface ActiveDeload {
  before: PlanSession[];
  /** When it was accepted. */
  appliedAt: string;
  /** A deload the mesocycle called for: the next one starts at MEV, not at the old level. */
  scheduled: boolean;
}

/**
 * The plan's latest applied deload that no restore has followed (a restore closes it whatever
 * its status: applied, rejected or undone); null when there is none. Rows in any order.
 */
export function lastDeload(changes: readonly LoggedChange[], planId: string): ActiveDeload | null {
  const hit = planLog(changes, planId).find((c) => c.summary.startsWith(RESTORE_SUMMARY_PREFIX) || (c.summary.startsWith(DELOAD_SUMMARY_PREFIX) && c.status === "applied"));
  if (!hit?.summary.startsWith(DELOAD_SUMMARY_PREFIX) || !Array.isArray(hit.before)) return null;
  return { before: hit.before as PlanSession[], appliedAt: hit.updatedAt ?? hit.at, scheduled: hit.summary.includes(SCHEDULED_MARK) };
}

export interface AdjustInput {
  plan: Plan;
  workouts: readonly Workout[];
  feedback: readonly SessionFeedback[];
  landmarks: readonly LandmarkOverride[];
  profile: Pick<Profile, "experience">;
  /** The plan's adjustment rows from change_log, any status (see adjustment log in the coach client). */
  changes: readonly LoggedChange[];
  now?: Date;
}

const DAY_MS = 86_400_000;
const ymd = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const signed = (n: number) => `${n > 0 ? "+" : "−"}${Math.abs(n)}`;
const listOf = (changes: readonly SetChange[]) => changes.map((c) => `${MUSCLE_LABEL[c.muscle]} ${signed(c.delta)}`).join(", ");

/** The lifts a block prescribes and the test week is built on: the starter six, and the first exercise of a session. */
const STARTERS = new Set(EXERCISES.map((e) => e.id));
export const isMain = (e: { exerciseId: string }, index: number) => index === 0 || STARTERS.has(e.exerciseId);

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
  if (soreness < 0) return { delta: 0, strained: false, reason: "soreness wasn't answered" };
  if (pump === 0 && workload === 0) return { delta: 2, strained: false, reason: "low pump and an easy workload" };
  if (pump >= 0 && pump <= 1 && workload >= 0 && workload <= 1) return { delta: 1, strained: false, reason: "pump and workload were fine and you recovered" };
  return { delta: 0, strained: false, reason: "no change needed" };
}

/** Whether the last two of the given sessions with an overall answer both went worse than expected. */
function slumping(workouts: readonly Workout[], feedback: readonly SessionFeedback[]): boolean {
  const performance = (w: Workout) => feedback.find((f) => f.workoutId === w.id && f.muscle === "overall")?.performance;
  const recent = workouts
    .filter((w) => performance(w) !== undefined)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .slice(0, 2);
  return recent.length === 2 && recent.every((w) => performance(w) === 0);
}

/**
 * Back to normal once a deload week is over: seven days after it was accepted, with a workout
 * finished since. An early deload gets its old set counts back; a scheduled one starts the next
 * mesocycle at MEV. Null when nothing differs.
 */
function restoreProposal(plan: Plan, d: ActiveDeload, mevs: Record<Muscle, { mev: number }>, week: string): WeeklyAdjustment | null {
  const before = plannedVolume(plan.sessions);
  const sessions = cloneSessions(plan.sessions);
  if (d.scheduled) {
    const old = plannedVolume(d.before);
    for (const m of MUSCLES) {
      const want = Math.min(old[m] ?? 0, mevs[m].mev);
      if (!old[m]) continue;
      while ((plannedVolume(sessions)[m] ?? 0) < want && addSet(sessions, m, () => true));
      while ((plannedVolume(sessions)[m] ?? 0) > want && removeSet(sessions, m, () => true));
    }
  } else restoreSets(sessions, d.before);
  const after = plannedVolume(sessions);
  const changes: SetChange[] = MUSCLES.flatMap((m) => {
    const delta = (after[m] ?? 0) - (before[m] ?? 0);
    return delta ? [{ muscle: m, delta, reason: d.scheduled ? "a new ramp starts at MEV" : "deload week is over" }] : [];
  });
  if (!changes.length) return null;
  return { week, changes, deload: false, sessions, summary: `${RESTORE_SUMMARY_PREFIX}: back to your normal sets (${listOf(changes)}).${weekTag(week)}` };
}

/**
 * Proposes next week's set changes from last week's feedback, or null when the week was already
 * proposed (see alreadyProposed), there was no feedback for this plan's sessions, or nothing needs
 * to change.
 *
 * Per muscle: still sore or too much work, one set fewer; low pump and easy work, two more; pump
 * OK or low and work about right, one more; otherwise none. Sets only go up when soreness was
 * answered, and in a plan with blocks only after an accumulation week. Weekly sets stay between the
 * lifter's MEV and MRV (a plan already outside them is never pushed further out). A deload, halving
 * the sets, comes when most trained muscles were strained, when last week's last two sessions went
 * worse than expected (never in a block's own deload or test week), or, in Size mode, when the
 * mesocycle says so. Size mode ramps each muscle from MEV toward MRV, at most two sets a week, while
 * feedback is positive; feedback of no change holds it and a strained one reverses it. Its mesocycle
 * is SIZE_CYCLE, counted from the first week with feedback. After a deload week, a restore
 * proposal comes first (see restoreProposal); until then nothing else is proposed.
 */
export function weeklyAdjustment(input: AdjustInput): WeeklyAdjustment | null {
  const { plan } = input;
  const now = input.now ?? new Date();
  const thisWeek = weekStart(now);
  const lastWeek = weekStart(new Date(thisWeek - 3 * DAY_MS));
  const week = ymd(lastWeek);
  if (alreadyProposed(input.changes, plan.id, week)) return null;

  const marks = landmarksFor(input.profile.experience, input.landmarks);
  const mine = input.workouts.filter((w) => w.planId === plan.id && w.endedAt);
  let noIncrease = false;
  const active = lastDeload(input.changes, plan.id);
  if (active) {
    const applied = Date.parse(active.appliedAt);
    if (now.getTime() - applied < 7 * DAY_MS || !mine.some((w) => Date.parse(w.endedAt!) > applied)) return null;
    const restore = restoreProposal(plan, active, marks, week);
    if (restore) return restore;
    noIncrease = true;
  }

  const lastIds = new Set(mine.filter((w) => Date.parse(w.startedAt) >= lastWeek && Date.parse(w.startedAt) < thisWeek).map((w) => w.id));
  const lastWorkouts = mine.filter((w) => lastIds.has(w.id));
  const rows = input.feedback.filter((f) => lastIds.has(f.workoutId) && f.muscle !== "overall");
  if (!rows.length) return null;

  const blocked = !!plan.blocks?.length;
  const allowed: Allowed = (e, i) => !blocked || !isMain(e, i);
  const anchor = Math.min(...input.feedback.flatMap((f) => mine.filter((w) => w.id === f.workoutId).map((w) => weekStart(new Date(w.startedAt)))));
  const cycle: Plan = blocked ? plan : { ...plan, blocks: [...SIZE_CYCLE], cycleStart: plan.cycleStart ?? new Date(anchor).toISOString() };
  const kindAt = (d: Date): BlockKind | undefined => cyclePosition(cycle, mine, d)?.block.kind;
  const lastKind = kindAt(new Date(lastWeek));
  const nowAt = cyclePosition(cycle, mine, now);
  const nowKind = nowAt?.block.kind;
  const ramp = !blocked && nowKind === "accumulation" && nowAt ? nowAt.week / Math.max(1, nowAt.weeks - 1) : null;
  const canIncrease = !noIncrease && (blocked ? lastKind === "accumulation" : lastKind !== "deload");

  const before = plannedVolume(plan.sessions);
  const verdicts = new Map<Muscle, Verdict>();
  for (const m of MUSCLES) {
    const own = rows.filter((f) => f.muscle === m);
    if (own.length && before[m]) verdicts.set(m, verdict(own));
  }

  const strained = [...verdicts.values()].filter((v) => v.strained).length;
  const offWeek = (k: BlockKind | undefined) => k === "deload" || k === "test";
  const early = !(offWeek(nowKind) && blocked) && !(blocked && offWeek(lastKind)) && lastKind !== "deload" && ((verdicts.size >= 2 && strained * 2 > verdicts.size) || slumping(lastWorkouts, input.feedback));
  const scheduled = !blocked && nowKind === "deload";
  const deload = early || scheduled;
  const sessions = cloneSessions(plan.sessions);
  const why = new Map<Muscle, string>();

  if (deload) {
    if (!halveSets(sessions, allowed)) return null;
    for (const m of MUSCLES) why.set(m, early ? "deload: recovery is running behind" : "scheduled deload");
  } else {
    for (const [m, v] of verdicts) {
      const planned = before[m]!;
      const { mev, mrv } = marks[m];
      let delta = v.delta > 0 && !canIncrease ? 0 : v.delta;
      const following = delta > 0 && ramp !== null;
      if (following) delta = Math.min(RAMP_STEP_MAX, Math.max(0, Math.round(mev + (mrv - mev) * ramp) - planned));
      // Never cut below MEV or add past MRV, but a plan already outside them isn't pulled the other way.
      delta = delta < 0 ? Math.max(delta, Math.min(planned, mev) - planned) : Math.min(delta, Math.max(planned, mrv) - planned);
      const step = delta < 0 ? removeSet : addSet;
      for (let i = 0; i < Math.abs(delta); i++) if (!step(sessions, m, allowed)) break;
      why.set(m, following ? `${v.reason}; following the ramp from ${mev} toward ${mrv} sets a week` : v.reason);
    }
  }

  const after = plannedVolume(sessions);
  const changes: SetChange[] = MUSCLES.flatMap((m) => {
    const delta = (after[m] ?? 0) - (before[m] ?? 0);
    return delta ? [{ muscle: m, delta, reason: why.get(m) ?? "knock-on from an exercise that trains several muscles" }] : [];
  });
  if (!changes.length) return null;
  const summary = deload
    ? `${DELOAD_SUMMARY_PREFIX} sets a week: ${listOf(changes)}. ${early ? "Recovery looked behind last week." : SCHEDULED_MARK}${weekTag(week)}`
    : `${SETS_SUMMARY_PREFIX} from last week's feedback: ${listOf(changes)}.${weekTag(week)}`;
  return { week, changes, deload, sessions, summary };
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
