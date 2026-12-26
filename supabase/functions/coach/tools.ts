// Runs the coach's tools for one signed-in lifter. Every query goes through the lifter's own JWT,
// so row level security decides what is visible; nothing here uses the service role.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  BASELINE_COLUMNS, BLOCK_LABEL, BadToolArgs, CHECKIN_COLUMNS, COACH_TOOLS, EXERCISE_COLUMNS, FEEDBACK_COLUMNS, GYM_COLUMNS, LANDMARK_COLUMNS, METRIC_COLUMNS, PLAN_COLUMNS, PROFILE_COLUMNS, PROFILE_DEFAULTS, READINESS_METRICS, SET_COLUMNS,
  canBeUnder18, checkinFromRow, exerciseFromRow, exerciseIdsIn, exerciseLookup, feedbackFromRow, feedbackReport, generatePlan, landmarkFromRow, setsText, fromRow, gymFromRow, parsePlanArgs, parseSessions, planFromRow, readinessForDay, workoutFromRow, cyclePosition, repMaxes, runCalcTool, summarize, withGym,
} from "../_shared/core.js";

export const tools = COACH_TOOLS;

const MAX_NOTES = 50;
const CARD_NOTE = "The lifter sees a card and decides. Do not say it is applied.";
const DAY_MS = 86_400_000;
/** The server's cap on one response. */
const PAGE = 1000;
const day = (iso: string) => iso.slice(0, 10);
export const validDay = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v.startsWith("0000")) return false;
  const parsed = Date.parse(v);
  return Number.isFinite(parsed) && day(new Date(parsed).toISOString()) === v;
};
const blockLabel = (kind: string) => BLOCK_LABEL[kind as keyof typeof BLOCK_LABEL];
const must = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw new Error("could not read your data");
  return r.data;
};
const clamp = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === "number" ? Math.min(hi, Math.max(lo, v)) : fallback);

interface NewPlan {
  name: string;
  trainingDays: number[];
  sessions: { name: string; exercises: { exerciseId: string; sets: { reps: number }[] }[] }[];
  blocks: { kind: string; weeks: number }[];
}

const PROFILE_PATCH = [
  ["goal", ["strength", "hypertrophy", "hybrid"]],
  ["tone", ["buddy", "professional"]],
  ["effort_scale", ["rpe", "rir"]],
] as const;

/** Returns `run(toolName, args)` for one lifter. */
export function coachTools(db: SupabaseClient, now: () => Date = () => new Date(), clientDay?: unknown) {
  const profile = async () => {
    const row = must(await db.from("profile").select(PROFILE_COLUMNS).maybeSingle().overrideTypes<typeof PROFILE_DEFAULTS, { merge: false }>());
    return { ...PROFILE_DEFAULTS, ...row };
  };

  async function activeGym() {
    const row = must(await db.from("gym").select(GYM_COLUMNS).eq("active", true).maybeSingle());
    return row ? gymFromRow(row) : null;
  }

  async function sets(a: { exercise?: string; sinceIso?: string; limit: number }) {
    type Row = Parameters<typeof fromRow>[0];
    // By id: a set logged between two pages pushes the last row of one page onto the next.
    const rows = new Map<string, Row>();
    for (let from = 0; from < a.limit; from += PAGE) {
      const size = Math.min(PAGE, a.limit - from);
      let q = db.from("workout_set").select(SET_COLUMNS);
      if (a.exercise) q = q.eq("exercise_id", a.exercise);
      if (a.sinceIso) q = q.gte("performed_at", a.sinceIso);
      const page = must(await q.order("performed_at", { ascending: false }).order("id").range(from, from + size - 1)) as Row[];
      for (const row of page) rows.set(row.id, row);
      if (page.length < size) break;
    }
    return [...rows.values()].map(fromRow);
  }

  let calc: ReturnType<typeof readCalc> | undefined;
  /** Read once, also for tools that run side by side; a failed read is tried again. */
  const calcContext = () =>
    (calc ??= readCalc().catch((e) => {
      calc = undefined;
      throw e;
    }));

  async function readCalc() {
    const p = withGym(await profile(), await activeGym());
    const recent = await sets({ sinceIso: new Date(now().getTime() - 90 * DAY_MS).toISOString(), limit: 5000 });
    const ids = [...new Set(recent.map((s: { exerciseId: string }) => s.exerciseId))];
    const rows = ids.length ? (must(await db.from("exercise").select(EXERCISE_COLUMNS).in("id", ids)) as Parameters<typeof exerciseFromRow>[0][]) : [];
    return { sets: recent, bar: p.bar_kg, plates: p.plates, now: now(), lookup: exerciseLookup(rows.map(exerciseFromRow)) };
  }

  /** Exercise ids to names, for those the library has. */
  async function namesOf(ids: string[]) {
    return new Map((must(await db.from("exercise").select("id, name").in("id", ids)) as { id: string; name: string }[]).map((r) => [r.id, r.name]));
  }

  /** Names of the exercises a model chose; throws for unknown and avoided ones. */
  async function allowedExercises(ids: string[]) {
    const names = await namesOf(ids);
    const missing = ids.filter((i) => !names.has(i));
    if (missing.length) throw new BadToolArgs(`unknown exercise ids: ${missing.join(", ")}; find ids with search_exercises`);
    const avoided = must(await db.from("exercise_pref").select("id").eq("pref", "avoid").in("id", ids)) as { id: string }[];
    if (avoided.length) throw new BadToolArgs(`the lifter avoids: ${avoided.map((p) => p.id).join(", ")}`);
    return names;
  }

  /** Stores a whole new plan as a proposal; accepting it makes it the active plan. */
  async function proposeNewPlan(plan: NewPlan, names: Map<string, string>) {
    const current = must(await db.from("plan").select("id").eq("active", true).maybeSingle()) as { id: string } | null;
    const summary = `New plan: ${plan.name}, ${plan.sessions.length} sessions a week`;
    const row = must(await db.from("change_log").insert({ kind: "plan", status: "proposed", summary, plan_id: null, before: { activePlanId: current?.id ?? null }, after: { name: plan.name, trainingDays: plan.trainingDays, sessions: plan.sessions, blocks: plan.blocks } }).select("id").single()) as { id: string };
    return {
      change_id: row.id,
      status: "proposed",
      name: plan.name,
      training_weekdays: plan.trainingDays,
      sessions: plan.sessions.map((s) => ({ name: s.name, exercises: s.exercises.map((e) => `${names.get(e.exerciseId)}: ${setsText(e.sets)}`) })),
      blocks: plan.blocks.map((b) => `${blockLabel(b.kind)} ${b.weeks}w`),
    };
  }

  return async function run(name: string, args: Record<string, unknown>): Promise<unknown> {
    switch (name) {
      case "get_profile": {
        const { plates: _plates, ...p } = await profile();
        const notes = must(await db.from("coach_note").select("note, created_at").order("created_at", { ascending: false }).limit(MAX_NOTES)) as { note: string; created_at: string }[];
        return { ...p, notes: notes.map((n) => ({ note: n.note, saved: day(n.created_at) })) };
      }
      case "get_gym":
        return await activeGym();
      case "get_history": {
        const days = clamp(args.days, 1, 365, 30);
        const rows = await sets({
          exercise: typeof args.exercise_id === "string" ? args.exercise_id : undefined,
          sinceIso: new Date(now().getTime() - days * DAY_MS).toISOString(),
          limit: clamp(args.limit, 1, 150, 100),
        });
        return rows.map((s) => ({ date: day(s.at), exercise_id: s.exerciseId, kg: s.weight, reps: s.reps, rpe: s.rpe, kind: s.kind && s.kind !== "normal" ? s.kind : undefined, skipped: s.skipped || undefined, target: s.target }));
      }
      case "get_feedback": {
        const since = new Date(now().getTime() - clamp(args.days, 1, 90, 14) * DAY_MS).toISOString();
        const rows = must(await db.from("session_feedback").select(FEEDBACK_COLUMNS).gte("created_at", since).order("created_at", { ascending: false }).limit(200)) as Parameters<typeof feedbackFromRow>[0][];
        const overrides = (must(await db.from("landmark").select(LANDMARK_COLUMNS)) as Parameters<typeof landmarkFromRow>[0][]).flatMap((r) => landmarkFromRow(r) ?? []);
        const ctx = await calcContext();
        return feedbackReport({ feedback: rows.map(feedbackFromRow), sets: ctx.sets, landmarks: overrides, experience: (await profile()).experience, now: ctx.now, lookup: ctx.lookup });
      }
      case "get_readiness": {
        const requestedDay = args.day;
        if (requestedDay !== undefined && !validDay(requestedDay)) throw new BadToolArgs("day must be YYYY-MM-DD");
        const date = validDay(clientDay) ? clientDay : requestedDay ?? day(now().toISOString());
        const [baselines, samples, checkin] = await Promise.all([
          db.from("baseline").select(BASELINE_COLUMNS),
          db.from("metric_sample").select(`${METRIC_COLUMNS}, updated_at`).eq("day", date).in("kind", READINESS_METRICS),
          db.from("checkin").select(CHECKIN_COLUMNS).eq("day", date).maybeSingle(),
        ]);
        const row = must(checkin);
        return readinessForDay(date, must(baselines) ?? [], must(samples) ?? [], row ? checkinFromRow(row) : undefined);
      }
      case "get_prs": {
        const all = await sets({ exercise: typeof args.exercise_id === "string" ? args.exercise_id : undefined, limit: 20_000 });
        return summarize(all).map((l) => ({
          exercise_id: l.exerciseId,
          best_e1rm: Math.round(l.e1rm * 10) / 10,
          rep_maxes: Object.fromEntries(repMaxes(l.sets)),
          last_pr: l.lastPr && { date: day(l.lastPr.set.at), kind: l.lastPr.kind, value: l.lastPr.value, reps: l.lastPr.reps },
        }));
      }
      case "get_plan": {
        const row = must(await db.from("plan").select(PLAN_COLUMNS).eq("active", true).maybeSingle());
        if (!row) return null;
        const plan = planFromRow(row);
        if (!plan.blocks) return plan;
        let q = db.from("workout").select("id, plan_id, session_id, name, started_at, ended_at").eq("plan_id", plan.id).not("ended_at", "is", null);
        if (plan.cycleStart) q = q.gte("started_at", plan.cycleStart);
        const done = (must(await q) as Parameters<typeof workoutFromRow>[0][]).map((r) => workoutFromRow({ ...r, exercises: [] }));
        const at = cyclePosition(plan, done, new Date());
        return { ...plan, position: at && { block: blockLabel(at.block.kind), block_week: at.week + 1, block_weeks: at.weeks, cycle_week: at.cycleWeek + 1, cycle_weeks: at.totalWeeks, cycle: at.cycle } };
      }
      case "search_exercises": {
        const words = (typeof args.query === "string" ? args.query : "").replace(/[%_,()\\]/g, " ").trim().slice(0, 60).split(/\s+/).filter(Boolean);
        if (!words.length) throw new BadToolArgs("query is required");
        let q = db.from("exercise").select("id, name, equipment, primary_muscles");
        for (const w of words) q = q.ilike("name", `%${w}%`);
        const rows = must(await q.limit(60)) as { id: string; name: string; equipment: string | null; primary_muscles: string[] | null }[];
        const prefs = new Map((must(await db.from("exercise_pref").select("id, pref").in("id", rows.map((r) => r.id))) as { id: string; pref: string }[]).map((p) => [p.id, p.pref]));
        const rank = (id: string) => ({ like: 0, dislike: 2, avoid: 3 })[prefs.get(id) ?? ""] ?? 1;
        return rows
          .sort((a, b) => rank(a.id) - rank(b.id) || a.name.length - b.name.length)
          .slice(0, clamp(args.limit, 1, 20, 10))
          .map((r) => ({ id: r.id, name: r.name, equipment: r.equipment, muscles: r.primary_muscles, preference: prefs.get(r.id) }));
      }
      case "save_note": {
        const note = typeof args.note === "string" ? args.note.trim() : "";
        if (!note || note.length > 500) throw new BadToolArgs("note must be 1 to 500 characters");
        const { count } = await db.from("coach_note").select("id", { count: "exact", head: true });
        if ((count ?? 0) >= MAX_NOTES) throw new BadToolArgs("too many notes; the lifter must delete some first");
        must(await db.from("coach_note").insert({ note }));
        return { saved: true };
      }
      case "ask_user": {
        const question = typeof args.question === "string" ? args.question.trim() : "";
        const options = Array.isArray(args.options) ? args.options.map((o) => (typeof o === "string" ? o.trim() : "")) : [];
        if (!question || question.length > 300) throw new BadToolArgs("question must be 1 to 300 characters");
        if (options.length < 2 || options.length > 6 || options.some((o) => !o || o.length > 40) || new Set(options).size !== options.length) {
          throw new BadToolArgs("options must be 2 to 6 different answers of up to 40 characters");
        }
        return { ask: { question, options }, note: "Shown to the lifter as tiles. Stop here and wait for their tap; do not write more." };
      }
      case "generate_plan_draft":
      case "generate_plan": {
        const days = args.days_per_week;
        if (typeof days !== "number") throw new BadToolArgs("days_per_week is required");
        const [p, gym, prefRows, all] = await Promise.all([profile(), activeGym(), db.from("exercise_pref").select("id, pref"), sets({ limit: 20_000 })]);
        const prefs = must(prefRows) as { id: string; pref: string }[];
        const e1rms = Object.fromEntries(summarize(all).map((l: { exerciseId: string; e1rm: number }) => [l.exerciseId, l.e1rm]));
        const made = generatePlan({
          goal: p.goal,
          under18: canBeUnder18(p.birth_year, now()),
          daysPerWeek: days,
          gym,
          bar: p.bar_kg,
          e1rms,
          avoid: new Set(prefs.filter((r) => r.pref === "avoid").map((r) => r.id)),
          liked: new Set(prefs.filter((r) => r.pref === "like").map((r) => r.id)),
          newId: () => crypto.randomUUID(),
          name: typeof args.name === "string" ? args.name : undefined,
        });
        if ("error" in made) throw new BadToolArgs(made.error);
        const ids = exerciseIdsIn(made.sessions);
        const names = await namesOf(ids);
        const missing = ids.filter((i) => !names.has(i));
        if (missing.length) throw new Error(`generator used unknown exercises: ${missing.join(", ")}`);
        if (name === "generate_plan_draft") return made;
        return { ...(await proposeNewPlan(made, names)), notes: made.notes, note: CARD_NOTE };
      }
      case "propose_plan": {
        const newId = () => crypto.randomUUID();
        const plan = parsePlanArgs({ ...args, blocks: Array.isArray(args.blocks) ? args.blocks.map((b) => ({ id: newId(), ...b })) : args.blocks }, newId);
        if (!plan.sessions.some((s) => s.exercises.length)) throw new BadToolArgs("the plan has no exercises");
        if (plan.blocks?.some((b) => b.kind === "test" || b.kind === "realization") && canBeUnder18((await profile()).birth_year, now())) {
          throw new BadToolArgs("by their birth year the lifter can be under 18: no test or realization block, and no max attempt");
        }
        const names = await allowedExercises(exerciseIdsIn(plan.sessions));
        return { ...(await proposeNewPlan({ ...plan, blocks: plan.blocks ?? [] }, names)), note: CARD_NOTE };
      }
      case "update_profile": {
        const patch: Record<string, string> = {};
        for (const [key, allowed] of PROFILE_PATCH) {
          const v = args[key];
          if (v === undefined) continue;
          if (typeof v !== "string" || !(allowed as readonly string[]).includes(v)) throw new BadToolArgs(`${key} must be one of ${allowed.join(", ")}`);
          patch[key] = v;
        }
        if (!Object.keys(patch).length) throw new BadToolArgs("nothing to change");
        const before = (await profile()) as Record<string, unknown>;
        // RLS limits the update to the lifter's own row; the filter only satisfies the client.
        must(await db.from("profile").update(patch).not("id", "is", null));
        must(await db.from("change_log").insert({
          kind: "profile",
          status: "applied",
          summary: `Profile: ${Object.entries(patch).map(([k, v]) => `${k} to ${v}`).join(", ")}`,
          before: Object.fromEntries(Object.keys(patch).map((k) => [k, before[k]])),
          after: patch,
        }));
        return { updated: patch };
      }
      case "propose_plan_change": {
        const summary = typeof args.summary === "string" ? args.summary.trim().slice(0, 500) : "";
        if (!summary) throw new BadToolArgs("summary is required");
        const parsed = parseSessions(args.sessions);
        if ("error" in parsed) throw new BadToolArgs(parsed.error);
        const plan = must(await db.from("plan").select("id, sessions").eq("active", true).maybeSingle()) as { id: string; sessions: unknown } | null;
        if (!plan) throw new BadToolArgs("there is no active plan to change");
        await allowedExercises(exerciseIdsIn(parsed.sessions));
        const row = must(await db.from("change_log").insert({ kind: "plan", status: "proposed", summary, plan_id: plan.id, before: plan.sessions, after: parsed.sessions }).select("id").single()) as { id: string };
        return { change_id: row.id, status: "proposed", note: CARD_NOTE };
      }
      default: {
        const out = runCalcTool(name, args, await calcContext());
        if (out === null) throw new Error(`unknown tool ${name}`);
        return out;
      }
    }
  };
}
