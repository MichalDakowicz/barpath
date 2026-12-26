// The coach's `show` tool: a picture under its answer, filled in from the lifter's own data. The model names what
// to show; what it cannot back up is refused, so no picture holds an invented number. When it shows nothing, code
// looks for the picture its answer is about.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  BadToolArgs, EXERCISE_COLUMNS, LANDMARK_COLUMNS, MAX_BLOCKS, MAX_BLOCK_JSON, bestE1rm, canBeUnder18, exerciseFromRow, exerciseIdsIn, exerciseLookup,
  barLoadBlock, landmarkFromRow, liftLookups, liftTrendBlock, liftsRead, matchBlocks, nextSession, plateRound, platesFor, prescribedSession, sessionBlock, volumeBlock,
} from "../_shared/core.js";

// The bundled core is JavaScript, so these need their types back.
type ExerciseRow = Parameters<typeof exerciseFromRow>[0];
type Workouts = Parameters<typeof prescribedSession>[2];
type Plan = Parameters<typeof prescribedSession>[0];
type PlannedSet = { weight?: number };
type Session = { id: string; name: string; exercises: { exerciseId: string; sets: PlannedSet[] }[] };

/** What the coach's other tools read already, as the lifter. */
export interface Reads {
  /** The bar and plates of the active gym, the last 90 days of sets. */
  calcContext(): Promise<{ sets: { exerciseId: string }[]; bar: number; plates: { kg: number; count: number }[]; now: Date; lookup: (id: string) => unknown }>;
  profile(): Promise<{ experience: string | null; birth_year: number | null }>;
  sets(a: { exercises: string[]; limit: number }): Promise<{ exerciseId: string; weight: number; skipped?: boolean; at: string }[]>;
  /** The active plan, its finished workouts and the place in its cycle, all in the lifter's wall time, as is `now`. */
  activePlan(): Promise<{ plan: Plan; done: Workouts; at: { cycleWeek: number } | null; now: Date } | null>;
  stopSigns(): Promise<string[]>;
  /** A moment in the lifter's wall time. */
  wall(at: string): string;
}
/** A tool of this turn that worked. */
export interface Read {
  name: string;
  args: Record<string, unknown>;
  out: unknown;
}
export interface Block {
  id: string;
  text: string;
}

const DAY_MS = 86_400_000;
/** A whole history of one lift; the newest sets of all lifts in a plan, which its loads build on. */
const LIFT_SETS = 20_000;
const PLAN_SETS = 5_000;

/** Returns `show(args)` for one turn, and `matching`. `said` is the message the coach is answering. */
export function showTool(db: SupabaseClient, read: Reads, said: string) {
  let shown = 0;

  async function exercises(ids: string[]) {
    const { data, error } = await db.from("exercise").select(EXERCISE_COLUMNS).in("id", ids);
    if (error) throw new Error("could not read your data");
    return exerciseLookup((data as unknown as ExerciseRow[]).map(exerciseFromRow));
  }

  async function exercise(id: unknown) {
    if (typeof id !== "string" || !id) throw new BadToolArgs("exercise_id is required");
    const found = (await exercises([id]))(id);
    if (!found) throw new BadToolArgs(`unknown exercise id ${id.slice(0, 80)}; find ids with search_exercises`);
    return found;
  }

  /** The active plan with this week's loads, worked out the way the app's Today does it. Null without one. */
  async function thisWeek() {
    const active = await read.activePlan();
    if (!active) return null;
    const { plan, done, at, now } = active;
    const ids = exerciseIdsIn(plan.sessions);
    const [ctx, lookup, logged] = await Promise.all([read.calcContext(), exercises(ids), read.sets({ exercises: ids, limit: PLAN_SETS })]);
    const options = { round: plateRound(ctx.bar, ctx.plates, lookup), ...liftLookups(logged, ctx.now.getTime()), now };
    return {
      plan, at, lookup,
      next: (nextSession(plan, done) ?? undefined) as Session | undefined,
      trained: (s: Session): Session => prescribedSession(plan, s, done, options),
    };
  }

  async function make(a: Record<string, unknown>) {
    switch (a.component) {
      case "lift_trend": {
        const lift = await exercise(a.exercise_id);
        const [ctx, sets] = await Promise.all([read.calcContext(), read.sets({ exercises: [lift.id], limit: LIFT_SETS })]);
        return liftTrendBlock({ exercise: lift, sets: sets.map((s) => ({ ...s, at: read.wall(s.at) })), weeks: a.weeks, now: new Date(read.wall(ctx.now.toISOString())) });
      }
      case "bar_load": {
        const lift = await exercise(a.exercise_id);
        const [ctx, profile, sets, week] = await Promise.all([read.calcContext(), read.profile(), read.sets({ exercises: [lift.id], limit: LIFT_SETS }), thisWeek()]);
        if (a.reps === 1 && canBeUnder18(profile.birth_year, ctx.now)) throw new BadToolArgs("by their birth year the lifter can be under 18: no max attempt");
        const planned = week ? (week.plan.sessions as Session[]).flatMap((s) => week.trained(s).exercises).filter((e) => e.exerciseId === lift.id).flatMap((e) => e.sets.flatMap((s) => s.weight ?? [])) : [];
        // As get_prs gives it, and the best of the last weeks.
        const e1rms = [bestE1rm(sets), bestE1rm(ctx.sets.filter((s) => s.exerciseId === lift.id))].flatMap((x: number | null) => (x ? [Math.round(x * 10) / 10] : []));
        const logged = sets.filter((s) => !s.skipped).map((s) => s.weight);
        return barLoadBlock({ exercise: lift, weight: a.weight, sets: a.sets, reps: a.reps, rir: a.rir, bar: ctx.bar, plates: ctx.plates, logged, planned, e1rms, said });
      }
      case "session": {
        const week = await thisWeek();
        if (!week) throw new BadToolArgs("they have no active plan");
        const sessions = week.plan.sessions as Session[];
        const session = a.session_id === undefined ? week.next : sessions.find((s) => s.id === a.session_id);
        if (!session) throw new BadToolArgs(`no such session in their active plan; it has ${sessions.map((s) => `${s.name} (${s.id})`).join(", ") || "none"}`);
        return sessionBlock({ plan: week.plan, session: week.trained(session), at: week.at, lookup: week.lookup });
      }
      case "volume": {
        const [ctx, profile, marks] = await Promise.all([read.calcContext(), read.profile(), db.from("landmark").select(LANDMARK_COLUMNS)]);
        if (marks.error) throw new Error("could not read your data");
        const landmarks = (marks.data as Parameters<typeof landmarkFromRow>[0][]).flatMap((r) => landmarkFromRow(r) ?? []);
        return volumeBlock({ sets: ctx.sets, days: a.days, experience: profile.experience, landmarks, now: ctx.now, lookup: ctx.lookup });
      }
      default:
        throw new BadToolArgs("component must be lift_trend, bar_load, session or volume");
    }
  }

  const show = async (a: Record<string, unknown>): Promise<{ block: Block }> => {
    if (shown >= MAX_BLOCKS) throw new BadToolArgs(`${MAX_BLOCKS} pictures a turn at most; go on in words`);
    // Counted before the first read: tools of one step run side by side.
    shown++;
    try {
      if (a.component === "bar_load" || a.component === "session") {
        const signs = await read.stopSigns();
        if (signs.length) throw new BadToolArgs(`no loads while a stop sign is not cleared: ${signs.join("; ")}`);
      }
      const block = { id: crypto.randomUUID(), ...(await make(a)) };
      if (JSON.stringify(block).length > MAX_BLOCK_JSON) throw new BadToolArgs("too long for a picture; say it in words");
      return { block };
    } catch (e) {
      shown--;
      throw e;
    }
  };

  /**
   * The pictures for an answer in which the model showed none (matchBlocks.ts has the rule), through `show` with all
   * its checks. None while a stop sign is open. A problem costs the picture, never the answer.
   */
  async function matching(reply: string, reads: readonly Read[]): Promise<Block[]> {
    const blocks: Block[] = [];
    try {
      if (!reads.length || (await read.stopSigns()).length) return [];
      const [week, ctx] = await Promise.all([thisWeek(), read.calcContext()]);
      const ids = [...new Set([...(week ? exerciseIdsIn(week.plan.sessions) : []), ...liftsRead(reads)])] as string[];
      const lookup = ids.length ? await exercises(ids) : () => undefined;
      const known = {
        lifts: ids.flatMap((id) => lookup(id) ?? []),
        sessions: week ? (week.plan.sessions as Session[]).map(week.trained) : [],
        next: week?.next?.id,
        perSide: (weight: number) => platesFor(weight, ctx.bar, ctx.plates)?.perSide ?? [],
      };
      for (const args of matchBlocks(said, reply, reads, known)) {
        const made = await show(args).catch(() => null);
        if (made) blocks.push(made.block);
      }
    } catch {
      // The words stand without it.
    }
    return blocks;
  }

  return { show, matching };
}
