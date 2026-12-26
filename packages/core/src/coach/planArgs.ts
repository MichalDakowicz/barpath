import { MAX_SETS_PER_EXERCISE } from "../adjustSets";
import { BLOCK_LABEL, BLOCK_WEEKS_MAX, BLOCK_WEEKS_MIN, parseBlocks, type PlanBlock } from "../blocks";
import type { PlanSession } from "../plan";
import { isWorkSet, SET_KINDS } from "../setKind";
import { MAX_EXERCISES, MAX_SESSIONS, MAX_SETS, parseSessions } from "./change";
import { BadToolArgs } from "./tools";

// A whole plan written by a model, for the coach's propose_plan and the MCP server's save_plan: the
// same schema to write it by and the same checks before anything is stored.

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });
const target = obj({
  reps: { type: "integer", minimum: 1, maximum: 100 },
  weight: { type: "number", minimum: 0, maximum: 1000, description: "Kilograms, calculated from the lifter's records. May be omitted." },
  rir: { type: "number", minimum: 0, maximum: 10 },
  kind: { type: "string", enum: SET_KINDS.map((kind) => kind.kind) },
}, ["reps"]);
const exercise = obj({
  exerciseId: { type: "string", minLength: 1 },
  rest: { type: "number", minimum: 0, maximum: 900, description: "Rest in seconds" },
  sets: { type: "array", items: target, minItems: 1, maxItems: MAX_SETS, description: `At most ${MAX_SETS_PER_EXERCISE} work sets per exercise.` },
}, ["exerciseId", "sets"]);

/** The plan's fields as JSON Schema. `sessionId` and `blockId` are the `id` properties, for a caller whose model has to send them. */
export const planFields = (sessionId: Record<string, unknown> = {}, blockId: Record<string, unknown> = {}) => ({
  name: { type: "string", minLength: 1, maxLength: 80 },
  training_days: { type: "array", items: { type: "integer", minimum: 1, maximum: 7 }, maxItems: 7, uniqueItems: true, description: "ISO weekdays (1 = Monday). Empty for a rotating schedule." },
  sessions: {
    type: "array",
    items: obj({ ...sessionId, name: { type: "string", minLength: 1, maxLength: 60 }, exercises: { type: "array", items: exercise, maxItems: MAX_EXERCISES } }, ["name", "exercises"]),
    minItems: 1,
    maxItems: MAX_SESSIONS,
  },
  blocks: {
    type: "array",
    items: obj({
      ...blockId,
      kind: { type: "string", enum: Object.keys(BLOCK_LABEL) },
      weeks: { type: "integer", minimum: BLOCK_WEEKS_MIN, maximum: BLOCK_WEEKS_MAX },
    }, [...Object.keys(blockId), "kind", "weeks"]),
    maxItems: 12,
  },
});

export interface PlanArgs {
  name: string;
  trainingDays: number[];
  sessions: PlanSession[];
  /** Undefined when none were sent. */
  blocks: PlanBlock[] | undefined;
}

/** The checked plan; throws BadToolArgs with a message the model can act on. A session sent without an id gets one from `newId`. Exercise ids are checked against the library by the caller. */
export function parsePlanArgs(args: Record<string, unknown>, newId: () => string): PlanArgs {
  const name = typeof args.name === "string" ? args.name.trim() : "";
  if (!name || name.length > 80) throw new BadToolArgs("name must be 1 to 80 characters.");
  const days = args.training_days;
  if (!Array.isArray(days) || days.some((d) => !Number.isInteger(d) || d < 1 || d > 7) || new Set(days).size !== days.length) {
    throw new BadToolArgs("training_days must be a list of distinct weekdays from 1 to 7.");
  }

  const parsed = parseSessions(
    Array.isArray(args.sessions) ? args.sessions.map((s: unknown) => (!s || typeof s !== "object" || Array.isArray(s) || "id" in s ? s : { ...s, id: newId() })) : args.sessions,
  );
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
  return { name, trainingDays: [...(days as number[])].sort((a, b) => a - b), sessions: parsed.sessions, blocks };
}
