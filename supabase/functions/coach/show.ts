// The coach's `show` tool: a picture under its answer, filled in from the lifter's own data. The model names what
// to show; what it cannot back up is refused, so no picture holds an invented number. Code then adds the pictures
// its answer lacks.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  BadToolArgs, EXERCISE_COLUMNS, MAX_BLOCKS, MAX_BLOCK_JSON, asksLoad, asksOther, barLoadBlock, bestE1rm, canBeUnder18, exerciseFromRow, exerciseIdsIn, exerciseLookup,
  isDoubt, liftTrendBlock, liftsRead, matchBlocks, plainText, platesFor, sessionBlock, volumeBlock,
} from "../_shared/core.js";

// The bundled core is JavaScript, so these need their types back.
type ExerciseRow = Parameters<typeof exerciseFromRow>[0];
type Session = { id: string; name: string; exercises: { exerciseId: string; sets: { reps: number; weight?: number }[] }[] };

/** What the coach's other tools read already, as the lifter. */
export interface Reads {
  /** The bar and plates of the active gym, the last 90 days of sets. */
  calcContext(): Promise<{ sets: { exerciseId: string }[]; bar: number; plates: { kg: number; count: number }[]; now: Date; lookup: (id: string) => unknown }>;
  profile(): Promise<{ experience: string | null; birth_year: number | null }>;
  sets(a: { exercises: string[]; limit: number }): Promise<{ exerciseId: string; weight: number; skipped?: boolean; at: string }[]>;
  /** The active plan and one round of its sessions as the app will ask for them, the next one first. */
  planned(): Promise<{ plan: Parameters<typeof sessionBlock>[0]["plan"]; coming: { session: Session; at: Parameters<typeof sessionBlock>[0]["at"] }[]; lookup: (id: string) => unknown } | null>;
  landmarks(): Promise<unknown[]>;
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
/** A whole history of one lift. */
const LIFT_SETS = 20_000;

/** Returns `show(args)` for one turn, and `matching`. `said` is the message the coach is answering, `reads` the tools of this turn so far. */
export function showTool(db: SupabaseClient, read: Reads, said: string, reads: readonly Read[]) {
  let shown = 0;
  /** What the model has drawn itself. */
  const drawn: string[] = [];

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

  async function make(a: Record<string, unknown>) {
    switch (a.component) {
      case "lift_trend": {
        const lift = await exercise(a.exercise_id);
        const [ctx, sets] = await Promise.all([read.calcContext(), read.sets({ exercises: [lift.id], limit: LIFT_SETS })]);
        return liftTrendBlock({ exercise: lift, sets: sets.map((s) => ({ ...s, at: read.wall(s.at) })), weeks: a.weeks, now: new Date(read.wall(ctx.now.toISOString())) });
      }
      case "bar_load": {
        const lift = await exercise(a.exercise_id);
        const [ctx, profile, sets, week] = await Promise.all([read.calcContext(), read.profile(), read.sets({ exercises: [lift.id], limit: LIFT_SETS }), read.planned()]);
        if (a.reps === 1 && canBeUnder18(profile.birth_year, ctx.now)) throw new BadToolArgs("by their birth year the lifter can be under 18: no max attempt");
        const inPlan = (week?.coming ?? []).flatMap((c) => c.session.exercises).filter((e) => e.exerciseId === lift.id).flatMap((e) => e.sets).filter((s) => s.weight);
        const planned = inPlan.map((s) => s.weight!);
        // The plan's own weight goes before one worked out from the estimated max, also when that was on the bar once.
        const byPlan = !!inPlan[0] && !asksOther(said, inPlan[0].reps);
        const next = byPlan && (asksLoad(said) || reads.some((r) => r.name === "calc_load" && (r.out as { weight?: unknown }).weight === a.weight));
        // As get_prs gives it, and the best of the last weeks.
        const e1rms = byPlan ? [] : [bestE1rm(sets), bestE1rm(ctx.sets.filter((s) => s.exerciseId === lift.id))].flatMap((x: number | null) => (x ? [Math.round(x * 10) / 10] : []));
        const logged = next ? [] : sets.filter((s) => !s.skipped).map((s) => s.weight);
        return barLoadBlock({ exercise: lift, weight: a.weight, sets: a.sets, reps: a.reps, rir: a.rir, bar: ctx.bar, plates: ctx.plates, logged, planned, e1rms, said });
      }
      case "session": {
        const week = await read.planned();
        if (!week) throw new BadToolArgs("they have no active plan");
        const found = a.session_id === undefined ? week.coming[0] : week.coming.find((c) => [c.session.id, c.session.name].includes(a.session_id as string));
        if (!found) throw new BadToolArgs(`no such session in their active plan; it has ${week.coming.map((c) => c.session.name).join(", ") || "none"}`);
        return sessionBlock({ plan: week.plan, session: found.session, at: found.at, lookup: week.lookup });
      }
      case "volume": {
        const [ctx, profile, landmarks] = await Promise.all([read.calcContext(), read.profile(), read.landmarks()]);
        return volumeBlock({ sets: ctx.sets, days: a.days, experience: profile.experience, landmarks, now: ctx.now, lookup: ctx.lookup });
      }
      default:
        throw new BadToolArgs("component must be lift_trend, bar_load, session or volume");
    }
  }

  const show = async (a: Record<string, unknown>): Promise<{ block: Block }> => {
    if (isDoubt(said)) throw new BadToolArgs("they asked whether you are sure: answer that in words, without a picture");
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
      drawn.push(String(a.component));
      return { block };
    } catch (e) {
      shown--;
      throw e;
    }
  };

  /**
   * The pictures an answer lacks, next to those the model showed (matchBlocks.ts has the rule), through `show` with
   * all its checks. None while a stop sign is open. A problem costs the picture, never the answer.
   */
  async function matching(reply: string): Promise<Block[]> {
    const blocks: Block[] = [];
    try {
      if (!reads.length || shown >= MAX_BLOCKS || (await read.stopSigns()).length) return [];
      const [week, ctx] = await Promise.all([read.planned(), read.calcContext()]);
      const ids = [...new Set([...(week ? exerciseIdsIn(week.plan.sessions) : []), ...liftsRead(reads)])] as string[];
      const lookup = ids.length ? await exercises(ids) : () => undefined;
      const known = {
        lifts: ids.flatMap((id) => lookup(id) ?? []),
        sessions: week?.coming.map((c) => c.session) ?? [],
        next: week?.coming[0]?.session.id,
        perSide: (weight: number) => platesFor(weight, ctx.bar, ctx.plates)?.perSide ?? [],
      };
      for (const args of matchBlocks(said, plainText(reply), reads, known, [...drawn])) {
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
