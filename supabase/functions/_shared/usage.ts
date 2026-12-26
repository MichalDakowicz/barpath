// What Claude requests cost, stored per lifter, turn and model for the month's total and its limit.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import type { OnUsage } from "./claude.ts";
import { claudeCostMicros } from "./core.js";

/** Collects one turn's usage. `stored` resolves when everything reported so far is written; it never throws. */
export function usageRecorder(admin: Pick<SupabaseClient, "rpc">, userId: string): { onUsage: OnUsage; stored: () => Promise<unknown> } {
  const turn = crypto.randomUUID();
  const writes: Promise<void>[] = [];
  return {
    onUsage(model, t) {
      const cost = claudeCostMicros(model, t);
      const write = async () => {
        // The lifter keeps their answer either way, so a failure only shows in the log, without who it was.
        let code = "no answer";
        try {
          const { error } = await admin.rpc("add_llm_usage", { p_user: userId, p_turn: turn, p_model: model, p_input: t.input, p_cache_write: t.cacheWrite, p_cache_read: t.cacheRead, p_output: t.output, p_cost_micros: cost });
          if (!error) return;
          code = error.code || code;
        } catch {
          // reported below
        }
        console.error(`llm usage not stored: ${model}, ${cost} micro-dollars, code ${code}`);
      };
      writes.push(write());
    },
    stored: () => Promise.all(writes),
  };
}
