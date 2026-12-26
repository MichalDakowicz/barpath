// Runs the coach's tools for one signed-in lifter. Every query goes through the lifter's own JWT,
// so row level security decides what is visible; nothing here uses the service role.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  BASELINE_COLUMNS, BLOCK_LABEL, BadToolArgs, CHECKIN_COLUMNS, COACH_TOOLS, EXERCISE_COLUMNS, FEEDBACK_COLUMNS, GYM_COLUMNS, LANDMARK_COLUMNS, METRIC_COLUMNS, PLAN_COLUMNS, PROFILE_COLUMNS, PROFILE_DEFAULTS, PROPOSING_TOOLS, READINESS_METRICS, SET_COLUMNS,
  bestE1rmSet, bestSets, canBeUnder18, checkinFromRow, checkPlan, clearanceIn, comingRound, comingSessions, cycleWords, dayIn, exerciseFromRow, exerciseIdsIn, exerciseLookup, faultsNotIn, feedbackFromRow, feedbackReport, findWords, generatePlan, healthNote, isHealthNoteKind, isNoteTopic, landmarkFromRow, newFaults, openStopSigns, plainText, setsText, fromRow, liftLookups, plateRound, wallTime, weekdayText, withDays, zoneOr, gymFromRow, parsePlanArgs, parseSessions, planFromRow, readinessForDay, workoutFromRow, cyclePosition, repMaxes, runCalcTool, summarize, withGym,
} from "../_shared/core.js";
import { readyTools } from "./ready.ts";
import { type Block, type Read, showTool } from "./show.ts";

export const tools = COACH_TOOLS;

const MAX_NOTES = 50;
/** A stop sign is saved even when the other notes are full. */
const MAX_HEALTH_NOTES = MAX_NOTES + 20;
const NOTE_MAX = 500;
const CARD_NOTE = "The lifter sees a card and decides. Do not say it is applied.";
const DAY_MS = 86_400_000;
/** The server's cap on one response. */
const PAGE = 1000;
export const validDay = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || v.startsWith("0000")) return false;
  const parsed = Date.parse(v);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === v;
};
const blockLabel = (kind: string) => BLOCK_LABEL[kind as keyof typeof BLOCK_LABEL];
const must = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw new Error("could not read your data");
  return r.data;
};
const clamp = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === "number" ? Math.min(hi, Math.max(lo, v)) : fallback);

// The bundled core is JavaScript, so these need their types back.
type LoggedSet = { weight: number; reps: number; rpe?: number; at: string; skipped?: boolean };
type Sessions = { name: string; exercises: { exerciseId: string; sets: { reps: number }[] }[] }[];
type PlanCheck = { faults: { text: string; value: string }[]; counted: string };

/** Newest first. */
const readNotes = async (db: SupabaseClient) =>
  must(await db.from("coach_note").select("note, created_at").order("created_at", { ascending: false }).limit(MAX_HEALTH_NOTES)) as { note: string; created_at: string }[];

/** The lifter's stop signs that no doctor has cleared yet, or the note with the doctor's yes that settled them. */
export async function healthOf(db: SupabaseClient): Promise<{ signs: string[]; cleared?: string }> {
  const notes = await readNotes(db);
  return { signs: openStopSigns(notes).map((n: { note: string }) => n.note), cleared: clearanceIn(notes)?.note };
}
const stopSigns = async (db: SupabaseClient): Promise<string[]> => (await healthOf(db)).signs;

/** Reads once a turn, also for tools that run side by side; a failed read is tried again. */
function once<T>(read: () => Promise<T>): () => Promise<T> {
  let kept: Promise<T> | undefined;
  return () =>
    (kept ??= read().catch((e) => {
      kept = undefined;
      throw e;
    }));
}

interface NewPlan {
  name: string;
  trainingDays: number[];
  sessions: Sessions;
  blocks: { kind: string; weeks: number }[];
}

const PROFILE_PATCH = [
  ["goal", ["strength", "hypertrophy", "hybrid"]],
  ["tone", ["buddy", "professional"]],
  ["effort_scale", ["rpe", "rir"]],
] as const;

/**
 * Returns `run(toolName, args)` for one lifter. `planner`: a plan the guide's count finds fault with is saved only
 * through keep_plan. `lifterSaid`: the lifter's own messages, newest first; a note is saved only in words from them.
 * An agent outside the app has a chat we do not see, so its notes are taken as they come, and its dates stay plain
 * and in UTC. In a chat of ours every date comes with its weekday, by the clock of `zone`, and the plan, the log and a
 * week's sets come ready to be said; `run(toolName, args, true)` gives the data itself, for the planner.
 */
export function coachTools(db: SupabaseClient, now: () => Date = () => new Date(), clientDay?: unknown, planner = false, lifterSaid?: readonly string[], timeZone?: unknown) {
  const zone: string = zoneOr(timeZone);
  const today = (): string => (validDay(clientDay) ? clientDay : dayIn(now().toISOString(), zone));
  /** The day something was logged. An older app sends no zone, and an evening west of Greenwich would come out as tomorrow. */
  const day = (at: string): string => {
    const logged: string = dayIn(at, zone);
    return lifterSaid && logged > today() ? today() : logged;
  };
  /** An estimated max as the apps show it, to the half kilo, so the coach's words say the same as its pictures and Records. */
  const e1rm = (kg: number): number => (lifterSaid ? Math.round(kg * 2) / 2 : Math.round(kg * 10) / 10);
  const setText = (s: LoggedSet) => `${s.weight} kg x ${s.reps}${s.rpe === undefined ? "" : ` at RPE ${s.rpe}`} on ${day(s.at)}`;

  const profile = async () => {
    const row = must(await db.from("profile").select(PROFILE_COLUMNS).maybeSingle().overrideTypes<typeof PROFILE_DEFAULTS, { merge: false }>());
    return { ...PROFILE_DEFAULTS, ...row };
  };

  async function activeGym() {
    const row = must(await db.from("gym").select(GYM_COLUMNS).eq("active", true).maybeSingle());
    return row ? gymFromRow(row) : null;
  }

  async function sets(a: { exercise?: string; exercises?: string[]; sinceIso?: string; limit: number }) {
    type Row = Parameters<typeof fromRow>[0];
    // By id: a set logged between two pages pushes the last row of one page onto the next.
    const rows = new Map<string, Row>();
    for (let from = 0; from < a.limit; from += PAGE) {
      const size = Math.min(PAGE, a.limit - from);
      let q = db.from("workout_set").select(SET_COLUMNS);
      if (a.exercise) q = q.eq("exercise_id", a.exercise);
      if (a.exercises) q = q.in("exercise_id", a.exercises);
      if (a.sinceIso) q = q.gte("performed_at", a.sinceIso);
      const page = must(await q.order("performed_at", { ascending: false }).order("id").range(from, from + size - 1)) as Row[];
      for (const row of page) rows.set(row.id, row);
      if (page.length < size) break;
    }
    return [...rows.values()].map(fromRow);
  }

  const calcContext = once(async () => {
    const [own, gym] = await Promise.all([profile(), activeGym()]);
    const p = withGym(own, gym);
    const recent = await sets({ sinceIso: new Date(now().getTime() - 90 * DAY_MS).toISOString(), limit: 5000 });
    const ids = [...new Set(recent.map((s: { exerciseId: string }) => s.exerciseId))];
    const rows = ids.length ? (must(await db.from("exercise").select(EXERCISE_COLUMNS).in("id", ids)) as Parameters<typeof exerciseFromRow>[0][]) : [];
    return { sets: recent, bar: p.bar_kg, plates: p.plates, gym, now: now(), lookup: exerciseLookup(rows.map(exerciseFromRow)) };
  });

  /** The active plan, its finished workouts, newest first, and the place in its cycle. */
  async function activePlan() {
    const row = must(await db.from("plan").select(PLAN_COLUMNS).eq("active", true).maybeSingle());
    if (!row) return null;
    const plan = planFromRow(row);
    const q = db.from("workout").select("id, plan_id, session_id, name, started_at, ended_at").eq("plan_id", plan.id).not("ended_at", "is", null).order("started_at", { ascending: false });
    // Weeks and training days turn over at the lifter's midnight; core asks the server's clock, which is UTC.
    const wall = (at: string): string => wallTime(at, zone);
    const local = { ...plan, ...(plan.cycleStart && { cycleStart: wall(plan.cycleStart) }) };
    const done = (must(await q) as Parameters<typeof workoutFromRow>[0][]).map((r) => workoutFromRow({ ...r, started_at: wall(r.started_at), exercises: [] }));
    const wallNow = new Date(wall(now().toISOString()));
    return { saved: plan, plan: local, done, now: wallNow, at: cyclePosition(local, done, wallNow) };
  }

  /** The plan as the app asks for it from here, one round of its sessions, the next one first. Null without one. */
  const planned = once(async () => {
    const active = await activePlan();
    if (!active) return null;
    const ids = exerciseIdsIn(active.plan.sessions);
    // The newest sets of all lifts in the plan, which its loads build on.
    const [ctx, found, logged] = await Promise.all([calcContext(), db.from("exercise").select(EXERCISE_COLUMNS).in("id", ids), sets({ exercises: ids, limit: 5000 })]);
    const lookup = exerciseLookup((must(found) as unknown as Parameters<typeof exerciseFromRow>[0][]).map(exerciseFromRow));
    const lifts = liftLookups(logged, now().getTime());
    const coming = comingRound(active.plan, active.done, today(), { round: plateRound(ctx.bar, ctx.plates, lookup), ...lifts });
    return { plan: active.plan, done: active.done, coming, lookup, last: lifts.last, bar: ctx.bar, plates: ctx.plates, gymSaved: !!ctx.gym };
  });

  const landmarks = async () => (must(await db.from("landmark").select(LANDMARK_COLUMNS)) as Parameters<typeof landmarkFromRow>[0][]).flatMap((r) => landmarkFromRow(r) ?? []);

  const reads: Read[] = [];
  const ready = readyTools({ calcContext, planned, profile, landmarks, logged, today, day, raw: runTool });
  /** The tool that draws, for a chat of ours. */
  const pictures = lifterSaid && showTool(db, { calcContext, profile, sets, planned, landmarks, stopSigns: () => stopSigns(db), wall: (at) => wallTime(at, zone) }, lifterSaid[0] ?? "", reads);
  /** The saved plan was read, with its ids. */
  let template = false;
  /** A doctor's yes was saved in this turn. */
  let clearing = false;

  /** Exercise ids to names, for those the library has. */
  async function namesOf(ids: string[]) {
    return new Map((must(await db.from("exercise").select("id, name").in("id", ids)) as { id: string; name: string }[]).map((r) => [r.id, r.name]));
  }

  /** Counts plans of one lifter by the guide; `ids` are all exercises in them. */
  async function planCounter(ids: string[], minutes?: number) {
    const [p, found] = await Promise.all([profile(), db.from("exercise").select(`${EXERCISE_COLUMNS}, secondary_muscles`).in("id", ids)]);
    const rows = must(found) as unknown as (Parameters<typeof exerciseFromRow>[0] & { secondary_muscles?: string[] })[];
    const lookup = exerciseLookup(rows.map((r) => ({ ...exerciseFromRow(r), helpers: r.secondary_muscles })));
    return (sessions: Sessions, trainingDays: number[]): PlanCheck =>
      checkPlan({ sessions, trainingDays, goal: p.goal, experience: p.experience, minutes: minutes ?? p.session_minutes, mainLifts: p.priority_lifts, lookup });
  }

  /** What the check refused last, for keep_plan. */
  let held: { save: () => Promise<object>; faults: PlanCheck["faults"]; asked?: boolean } | undefined;

  /** Saves a checked proposal, or holds it back and says what is off. */
  async function saveChecked(check: PlanCheck, faults: PlanCheck["faults"], save: () => Promise<object>) {
    if (!planner || !faults.length) return { ...(await save()), counted: check.counted };
    held = { save, faults };
    throw new BadToolArgs(
      `Not saved, off by the guide's count: ${faults.map((f) => f.text).join("; ")}. ${check.counted} Fix it and send it again whole. If the lifter wants it like this or you chose it on purpose, call keep_plan with the reason; it saves exactly this.`,
    );
  }

  /** Stores a proposal, for the lifter to accept or reject. */
  async function propose(change: Record<string, unknown>) {
    return must(await db.from("change_log").insert({ kind: "plan", status: "proposed", ...change }).select("id").single()) as { id: string };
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
    // A card is not lost over this sentence.
    const weeks = await weeksOf(plan).catch(() => null);
    const row = await propose({ summary, plan_id: null, before: { activePlanId: current?.id ?? null }, after: { name: plan.name, trainingDays: plan.trainingDays, sessions: plan.sessions, blocks: plan.blocks } });
    return {
      change_id: row.id,
      status: "proposed",
      name: plan.name,
      training_weekdays: lifterSaid ? plan.trainingDays.map(weekdayText) : plan.trainingDays,
      sessions: plan.sessions.map((s) => ({ name: s.name, exercises: s.exercises.map((e) => `${names.get(e.exerciseId)}: ${setsText(e.sets)}`) })),
      blocks: plan.blocks.map((b) => `${blockLabel(b.kind)} ${b.weeks}w`),
      ...(weeks && { weeks }),
    };
  }

  /** What the app asks for in the weeks of a new plan's cycle, in words; null without one. */
  async function weeksOf(plan: NewPlan): Promise<string | null> {
    if (!plan.blocks.length) return null;
    const ids = exerciseIdsIn(plan.sessions);
    const [ctx, found, logged] = await Promise.all([calcContext(), db.from("exercise").select(EXERCISE_COLUMNS).in("id", ids), sets({ exercises: ids, limit: 5000 })]);
    const lookup = exerciseLookup((must(found) as unknown as Parameters<typeof exerciseFromRow>[0][]).map(exerciseFromRow));
    return cycleWords(plan.sessions, plan.blocks, { round: plateRound(ctx.bar, ctx.plates, lookup), ...liftLookups(logged, now().getTime()) }, lookup);
  }

  async function run(name: string, args: Record<string, unknown>, raw = false): Promise<unknown> {
    // The coach that changes a plan itself writes the new version from the saved one.
    const saved = raw || (name === "get_plan" && args.template === true);
    const out = (lifterSaid && !saved ? await ready(name, args) : undefined) ?? (await runTool(name, args));
    template ||= saved && name === "get_plan";
    if (!lifterSaid) return out;
    reads.push({ name, args, out });
    // A picture has its own dates and a question its own words.
    return name === "show" || name === "ask_user" ? out : withDays(out, today(), zone);
  }

  /** The sets get_history asks for, newest first. */
  async function logged(args: Record<string, unknown>) {
    const limit = clamp(args.limit, 1, 150, 100);
    const rows = await sets({
      exercise: typeof args.exercise_id === "string" ? args.exercise_id : undefined,
      sinceIso: new Date(now().getTime() - clamp(args.days, 1, 365, 30) * DAY_MS).toISOString(),
      limit,
    });
    return { rows, limit };
  }

  /** "102.5 kg x 6 at RPE 7 on 2026-12-17, again on 2026-12-24": without the second day the log seems to contradict the record. */
  const bestText = (s: LoggedSet, all: LoggedSet[]) => {
    const last = all.filter((x) => !x.skipped && x.weight === s.weight && x.reps === s.reps).map((x) => day(x.at)).sort().at(-1);
    return `${setText(s)}${lifterSaid && last && last > day(s.at) ? `, again on ${last}` : ""}`;
  };

  async function runTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    if (name === "generate_plan" || PROPOSING_TOOLS.includes(name)) {
      const signs = await stopSigns(db);
      if (signs.length) throw new BadToolArgs(`no plan can be proposed, a stop sign is not cleared: ${signs.join("; ")}. The lifter needs a doctor's yes first; when they have it, it is saved with save_note, health cleared.`);
    }
    // Whatever becomes of a new version, the one before it is no longer the one to keep.
    if (name === "propose_plan" || name === "propose_plan_change") held = undefined;
    switch (name) {
      case "get_profile": {
        const { plates: _plates, ...p } = await profile();
        const notes = await readNotes(db);
        return { ...p, notes: notes.map((n) => ({ note: n.note, saved: day(n.created_at) })) };
      }
      case "get_gym":
        return await activeGym();
      case "get_history": {
        const { rows } = await logged(args);
        return rows.map((s) => ({ date: day(s.at), exercise_id: s.exerciseId, kg: s.weight, reps: s.reps, rpe: s.rpe, kind: s.kind && s.kind !== "normal" ? s.kind : undefined, skipped: s.skipped || undefined, target: s.target }));
      }
      case "get_feedback": {
        const since = new Date(now().getTime() - clamp(args.days, 1, 90, 14) * DAY_MS).toISOString();
        const rows = must(await db.from("session_feedback").select(FEEDBACK_COLUMNS).gte("created_at", since).order("created_at", { ascending: false }).limit(200)) as Parameters<typeof feedbackFromRow>[0][];
        const overrides = await landmarks();
        const ctx = await calcContext();
        return feedbackReport({ feedback: rows.map(feedbackFromRow).map((f: { createdAt: string }) => ({ ...f, createdAt: day(f.createdAt) })), sets: ctx.sets, landmarks: overrides, experience: (await profile()).experience, now: ctx.now, lookup: ctx.lookup });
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
          best_e1rm: e1rm(l.e1rm),
          ...(lifterSaid && { e1rm_for_calc_load: Math.round(l.e1rm * 10) / 10 }),
          best_e1rm_set: ((best) => best && setText(best.set))(bestE1rmSet(l.sets)),
          best_sets: bestSets(l.sets).map((s: LoggedSet) => bestText(s, l.sets)),
          rep_maxes: Object.fromEntries(repMaxes(l.sets)),
          last_pr: l.lastPr && { date: day(l.lastPr.set.at), kind: l.lastPr.kind, value: l.lastPr.kind === "e1rm" ? e1rm(l.lastPr.value) : l.lastPr.value, reps: l.lastPr.reps },
        }));
      }
      case "get_plan": {
        const active = await activePlan();
        if (!active) return null;
        const { saved, done, at } = active;
        const plan = lifterSaid
          ? {
              ...saved,
              trainingDays: saved.trainingDays.map(weekdayText),
              coming: comingSessions(active.plan, done, today()).map((c: { day: string; session: { name: string } }) => `${c.day}: ${c.session.name}`),
            }
          : saved;
        if (!plan.blocks) return plan;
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
        const sent = typeof args.note === "string" ? args.note.trim() : "";
        const { health, topic } = args;
        if (health !== undefined && !isHealthNoteKind(health)) throw new BadToolArgs("health must be stop_sign or cleared, or left out");
        const clears = health === "cleared";
        if (clears && (clearing || !(await stopSigns(db)).length)) {
          throw new BadToolArgs("not saved: no stop sign is open, so there is nothing to clear. A doctor's yes to a condition is an ordinary note: leave health out");
        }
        const said = lifterSaid && sent ? findWords(sent, clears ? lifterSaid.slice(0, 1) : lifterSaid) : sent;
        if (said === null && clears) throw new BadToolArgs("not saved: a clearance is only what the lifter says in their latest message, copied from it");
        if (said === null) {
          throw new BadToolArgs("not saved: the lifter did not write these words. note has to be one unbroken piece of one of their messages, copied without a change; what it is about goes into topic");
        }
        if (lifterSaid && topic !== undefined && !isNoteTopic(topic)) throw new BadToolArgs("topic must be one of the listed ones, or left out");
        const note =
          said && health ? healthNote(health, today(), said)
          : said && lifterSaid && topic ? `${topic}: ${said}`
          : said;
        if (!note || note.length > NOTE_MAX) throw new BadToolArgs(`note must be 1 to ${NOTE_MAX - (note.length - said.length)} characters`);
        const { count } = await db.from("coach_note").select("id", { count: "exact", head: true });
        if ((count ?? 0) >= (health ? MAX_HEALTH_NOTES : MAX_NOTES)) throw new BadToolArgs("too many notes; the lifter must delete some first");
        // Tools of one step run side by side: the second clearance finds the first one here.
        if (clears && clearing) throw new BadToolArgs("not saved: it is being saved already");
        clearing ||= clears;
        try {
          must(await db.from("coach_note").insert({ note }));
        } catch (e) {
          if (clears) clearing = false;
          throw e;
        }
        return { saved: true, ...(clears && lifterSaid && { next: "Settled. Answer as you normally would, with no condition and no reminder about the doctor." }) };
      }
      case "ask_user": {
        const question = typeof args.question === "string" ? plainText(args.question.trim()) : "";
        const options = Array.isArray(args.options) ? args.options.map((o) => (typeof o === "string" ? plainText(o.trim()) : "")) : [];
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
        if (name === "generate_plan_draft") {
          if (!planner) return made;
          const check = (await planCounter(ids))(made.sessions, made.trainingDays);
          return { ...made, training_weekdays: made.trainingDays.map(weekdayText), off: check.faults.map((f) => f.text) };
        }
        return { ...(await proposeNewPlan(made, names)), notes: made.notes, note: CARD_NOTE };
      }
      case "propose_plan": {
        const newId = () => crypto.randomUUID();
        const plan = parsePlanArgs({ ...args, blocks: Array.isArray(args.blocks) ? args.blocks.map((b) => ({ id: newId(), ...b })) : args.blocks }, newId);
        if (!plan.sessions.some((s) => s.exercises.length)) throw new BadToolArgs("the plan has no exercises");
        if (plan.blocks?.some((b) => b.kind === "test" || b.kind === "realization") && canBeUnder18((await profile()).birth_year, now())) {
          throw new BadToolArgs("by their birth year the lifter can be under 18: no test or realization block, and no max attempt");
        }
        const minutes = args.session_minutes;
        if (minutes !== undefined && !(typeof minutes === "number" && minutes > 0)) throw new BadToolArgs("session_minutes must be a positive number");
        const ids = exerciseIdsIn(plan.sessions);
        const [names, count] = await Promise.all([allowedExercises(ids), planCounter(ids, minutes)]);
        const check = count(plan.sessions, plan.trainingDays);
        return await saveChecked(check, check.faults, async () => ({ ...(await proposeNewPlan({ ...plan, blocks: plan.blocks ?? [] }, names)), note: CARD_NOTE }));
      }
      case "keep_plan": {
        const reason = typeof args.reason === "string" ? args.reason.trim() : "";
        if (!reason) throw new BadToolArgs("reason is required");
        if (!held) throw new BadToolArgs("the check has refused nothing; propose the plan first");
        // Asked once: the lifter reads the reason, but a plan is not lost over it.
        const untold = held.asked ? [] : (faultsNotIn(reason, held.faults) as PlanCheck["faults"]);
        if (untold.length) {
          held.asked = true;
          throw new BadToolArgs(`not saved yet: the lifter reads the reason, and it does not give them this with its number: ${untold.map((f) => f.text).join("; ")}. Call keep_plan again.`);
        }
        return { ...(await held.save()), stays_off: held.faults.map((f) => f.text), reason, note: CARD_NOTE };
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
        if (lifterSaid && !planner && !template) throw new BadToolArgs("read the plan as it is saved first: get_plan with template true. Then send all its sessions, with their ids and your change");
        const summary = typeof args.summary === "string" ? args.summary.trim().slice(0, 500) : "";
        if (!summary) throw new BadToolArgs("summary is required");
        const parsed = parseSessions(args.sessions);
        if ("error" in parsed) throw new BadToolArgs(parsed.error);
        const plan = must(await db.from("plan").select("id, sessions, training_days").eq("active", true).maybeSingle()) as { id: string; sessions: Sessions; training_days: number[] } | null;
        if (!plan) throw new BadToolArgs("there is no active plan to change");
        await allowedExercises(exerciseIdsIn(parsed.sessions));
        const save = async () => {
          const row = await propose({ summary, plan_id: plan.id, before: plan.sessions, after: parsed.sessions });
          return { change_id: row.id, status: "proposed", note: CARD_NOTE };
        };
        if (!planner) return await save();
        const count = await planCounter(exerciseIdsIn([...plan.sessions, ...parsed.sessions]));
        const check = count(parsed.sessions, plan.training_days);
        return await saveChecked(check, newFaults(count(plan.sessions, plan.training_days), check), save);
      }
      case "show":
        if (!pictures) throw new Error(`unknown tool ${name}`);
        return await pictures.show(args);
      default: {
        const out = runCalcTool(name, args, await calcContext());
        if (out === null) throw new Error(`unknown tool ${name}`);
        return out;
      }
    }
  }

  /** The pictures the finished answer of this turn lacks. */
  return Object.assign(run, { matching: async (reply: string): Promise<Block[]> => (pictures ? await pictures.matching(reply) : []) });
}
