// Bounds what bad connector tokens can cost. There is no limit by address: Claude.ai and ChatGPT
// call for many lifters from shared ones, so it would lock valid tokens out.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

const MAX_BATCH = 100;
const MAX_BAD_PER_MINUTE = 30;

/**
 * Finds tokens by hash with one query at a time; those arriving meanwhile share the next one. So a
 * flood keeps at most one query busy per worker, and a valid token waits its turn, never refused.
 */
function tokenFinder<Row extends { token_hash: string }>(query: (hashes: string[]) => Promise<Row[]>) {
  const waiting = new Map<string, PromiseWithResolvers<Row | undefined>>();
  let busy = false;

  async function drain() {
    busy = true;
    while (waiting.size) {
      const batch = [...waiting].slice(0, MAX_BATCH);
      // Removed before the query starts: a later request must not get an answer from before a revoke.
      for (const [hash] of batch) waiting.delete(hash);
      try {
        const rows = new Map((await query(batch.map(([hash]) => hash))).map((row) => [row.token_hash, row]));
        for (const [hash, answer] of batch) answer.resolve(rows.get(hash));
      } catch (e) {
        for (const [, answer] of batch) answer.reject(e);
      }
    }
    busy = false;
  }

  return (hash: string): Promise<Row | undefined> => {
    const answer = waiting.get(hash) ?? Promise.withResolvers<Row | undefined>();
    waiting.set(hash, answer);
    if (!busy) void drain();
    return answer.promise;
  };
}

/** Counts one bad token. Returns the seconds to wait once this minute has had too many, else 0. */
function badTokenLimit(now: () => number) {
  let minute = 0;
  let count = 0;
  return (): number => {
    const seconds = Math.floor(now() / 1000);
    const current = Math.floor(seconds / 60);
    if (current !== minute) [minute, count] = [current, 0];
    return ++count > MAX_BAD_PER_MINUTE ? 60 - (seconds % 60) : 0;
  };
}

interface TokenRow {
  id: string;
  user_id: string;
  last_used_at: string | null;
  token_hash: string;
}

export type TokenResult = { status: 200; row: TokenRow } | { status: 401 } | { status: 429; retryAfter: number };

/** Returns `check(hash)`. The lookup comes before the limit, so a valid token always gets through. */
export function tokenCheck(admin: SupabaseClient, now: () => number = Date.now, timeoutMs = 2_000) {
  const find = tokenFinder(async (hashes) => {
    // Everyone waits behind this query: no retries, and a stuck one is given up.
    const { data, error } = await admin.from("mcp_token").select("id, user_id, last_used_at, token_hash").in("token_hash", hashes)
      .retry(false).abortSignal(AbortSignal.timeout(timeoutMs)).overrideTypes<TokenRow[], { merge: false }>();
    if (error) throw error;
    return data;
  });
  const badToken = badTokenLimit(now);

  return async (hash: string): Promise<TokenResult> => {
    const row = await find(hash);
    if (row) return { status: 200, row };
    const retryAfter = badToken();
    return retryAfter ? { status: 429, retryAfter } : { status: 401 };
  };
}
