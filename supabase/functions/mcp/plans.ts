import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  BadToolArgs, BLOCK_LABEL, BLOCK_WEEKS_MAX, BLOCK_WEEKS_MIN, isWorkSet, MAX_EXERCISES,
  MAX_SESSIONS, MAX_SETS, MAX_SETS_PER_EXERCISE, parseBlocks, parseSessions, PLAN_COLUMNS, SET_KINDS,
} from "../_shared/core.js";
import { toMcpTool } from "../_shared/mcp.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/;
const planIdSchema = { type: "string", format: "uuid" };
const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const target = obj({
  reps: { type: "integer", minimum: 1, maximum: 100 },
  weight: { type: "number", minimum: 0, maximum: 1000, description: "Kilograms, calculated from the lifter's records. May be omitted." },
  rir: { type: "number", minimum: 0, maximum: 10 },
  kind: { type: "string", enum: SET_KINDS.map((kind: { kind: string }) => kind.kind) },
}, ["reps"]);
const exercise = obj({
  exerciseId: { type: "string", minLength: 1 },
  rest: { type: "number", minimum: 0, maximum: 900, description: "Rest in seconds" },
  sets: { type: "array", items: target, minItems: 1, maxItems: MAX_SETS, description: `At most ${MAX_SETS_PER_EXERCISE} work sets per exercise.` },
}, ["exerciseId", "sets"]);
const session = obj({
  id: { type: "string", minLength: 1, description: "Keep the existing ID on edits. If omitted on replace, a unique matching session name can keep its ID." },
  name: { type: "string", minLength: 1, maxLength: 60 },
  exercises: { type: "array", items: exercise, maxItems: MAX_EXERCISES },
}, ["name", "exercises"]);
const block = obj({
  id: { type: "string", minLength: 1 },
  kind: { type: "string", enum: Object.keys(BLOCK_LABEL) },
  weeks: { type: "integer", minimum: BLOCK_WEEKS_MIN, maximum: BLOCK_WEEKS_MAX },
}, ["id", "kind", "weeks"]);

export const planSpecs = [
  toMcpTool({ name: "list_plans", description: "List the lifter's plans with their session names, weekdays, blocks, and active status.", parameters: obj({}) }, true),
  toMcpTool({ name: "get_plan_by_id", description: "Get a plan and its full session list by ID.", parameters: obj({ plan_id: planIdSchema }, ["plan_id"]) }, true),
  toMcpTool({
    name: "save_plan",
    description: "Apply an approved plan. Omit plan_id to create it. Supply the entire session list to replace an existing plan and keep IDs for sessions that still exist.",
    parameters: obj({
      plan_id: planIdSchema,
      name: { type: "string", minLength: 1, maxLength: 80 },
      training_days: { type: "array", items: { type: "integer", minimum: 1, maximum: 7 }, maxItems: 7, uniqueItems: true, description: "ISO weekdays (1 = Monday). Empty for a rotating schedule." },
      sessions: { type: "array", items: session, minItems: 1, maxItems: MAX_SESSIONS },
      blocks: { type: "array", items: block, maxItems: 12, description: "Omit to keep existing blocks. Send an empty array to clear the cycle." },
      cycle_start: { anyOf: [{ type: "string", format: "date-time" }, { type: "string", format: "date" }, { type: "null" }], description: "An explicit start for the strength cycle. By default a newly added cycle starts now." },
      activate: { type: "boolean", description: "True switches to this plan. False makes it inactive. Omit to keep the current status (new plans start inactive)." },
      allow_avoided: { type: "boolean", description: "Set to true only if the lifter explicitly asked to include exercises they marked avoid." },
    }, ["name", "training_days", "sessions"]),
  }, false),
  toMcpTool({ name: "set_active_plan", description: "Switch to the approved plan, deactivating the previous active plan.", parameters: obj({ plan_id: planIdSchema }, ["plan_id"]) }, false),
];

function planId(value: unknown): string {
  if (typeof value !== "string" || !UUID.test(value)) throw new BadToolArgs("plan_id must be a plan UUID.");
  return value;
}

function saveArgs(args: Record<string, unknown>) {
  const name = typeof args.name === "string" ? args.name.trim() : "";
  if (!name || name.length > 80) throw new BadToolArgs("name must be 1 to 80 characters.");
  const days = args.training_days;
  if (!Array.isArray(days) || days.some((d) => !Number.isInteger(d) || d < 1 || d > 7) || new Set(days).size !== days.length) {
    throw new BadToolArgs("training_days must be a list of distinct weekdays from 1 to 7.");
  }
  if (args.activate !== undefined && typeof args.activate !== "boolean") throw new BadToolArgs("activate must be a boolean.");
  if (args.allow_avoided !== undefined && typeof args.allow_avoided !== "boolean") throw new BadToolArgs("allow_avoided must be a boolean.");

  // Give the shared validator temporary IDs. The RPC resolves omitted IDs against the locked plan.
  const missingIds = new Set<number>();
  const withSessionIds = Array.isArray(args.sessions) ? args.sessions.map((s: unknown, index) => {
    if (!s || typeof s !== "object" || Array.isArray(s) || "id" in s) return s;
    missingIds.add(index);
    return { ...s, id: crypto.randomUUID() };
  }) : args.sessions;
  const parsed = parseSessions(withSessionIds);
  if ("error" in parsed) throw new BadToolArgs(parsed.error);
  for (const [i, s] of parsed.sessions.entries()) {
    for (const [j, e] of s.exercises.entries()) {
      if (e.sets.filter(isWorkSet).length > MAX_SETS_PER_EXERCISE) {
        throw new BadToolArgs(`sessions[${i}].exercises[${j}] can have up to ${MAX_SETS_PER_EXERCISE} work sets.`);
      }
    }
  }

  const blocks = args.blocks === undefined ? undefined : parseBlocks(args.blocks);
  if (blocks !== undefined && (!Array.isArray(args.blocks) || args.blocks.length !== blocks.length)) {
    throw new BadToolArgs("blocks must contain up to 12 valid blocks with unique IDs.");
  }
  const cycleStart = args.cycle_start;
  if (cycleStart !== undefined && cycleStart !== null) {
    if (typeof cycleStart !== "string" || !ISO_DATE.test(cycleStart) || !Number.isFinite(Date.parse(cycleStart))
      || new Date(`${cycleStart.slice(0, 10)}T00:00:00Z`).toISOString().slice(0, 10) !== cycleStart.slice(0, 10)) {
      throw new BadToolArgs("cycle_start must be an ISO date or a timestamp with a time zone.");
    }
  }

  return {
    p_plan_id: args.plan_id === undefined ? null : planId(args.plan_id),
    p_plan: {
      name, training_days: [...days].sort((a, b) => a - b),
      sessions: parsed.sessions.map(({ id, ...session }, index) => missingIds.has(index) ? session : { id, ...session }),
      ...(blocks !== undefined && { blocks }), ...(cycleStart !== undefined && { cycle_start: cycleStart }),
      ...(args.allow_avoided === true && { allow_avoided: true }),
    },
    p_activate: args.activate ?? null,
  };
}

export function planTools(db: SupabaseClient) {
  async function apply(args: ReturnType<typeof saveArgs> | { p_plan_id: string; p_plan: null; p_activate: true }) {
    const { data, error } = await db.rpc("apply_mcp_plan", args);
    if (error?.code === "P0002") throw new BadToolArgs("Plan not found.");
    if (error?.code === "BP001") throw new BadToolArgs("Unknown exercise IDs. Use search_exercises to find valid IDs.");
    if (error?.code === "BP002") throw new BadToolArgs(error.message);
    if (error?.code === "23505") throw new BadToolArgs("The active plan changed during this request. Reload your plans and try again.");
    if (error) throw new Error("could not apply the plan");
    return data;
  }

  return async (name: string, args: Record<string, unknown>): Promise<unknown> => {
    switch (name) {
      case "list_plans": {
        type Row = Record<string, unknown> & { sessions: { name: string }[] };
        const { data, error } = await db.from("plan").select(PLAN_COLUMNS).order("updated_at", { ascending: false }).overrideTypes<Row[], { merge: false }>();
        if (error) throw new Error("could not list the plans");
        return data.map(({ sessions, ...plan }) => ({ ...plan, session_names: sessions.map((s) => s.name) }));
      }
      case "get_plan_by_id": {
        const { data, error } = await db.from("plan").select(PLAN_COLUMNS).eq("id", planId(args.plan_id)).maybeSingle();
        if (error) throw new Error("could not read the plan");
        if (!data) throw new BadToolArgs("Plan not found.");
        return data;
      }
      case "save_plan":
        return await apply(saveArgs(args));
      case "set_active_plan":
        return await apply({ p_plan_id: planId(args.plan_id), p_plan: null, p_activate: true });
      default:
        throw new Error("unknown plan tool");
    }
  };
}
