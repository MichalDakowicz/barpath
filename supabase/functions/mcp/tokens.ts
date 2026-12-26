// Bounds what bad connector tokens can cost. There is no limit by address: Claude.ai and ChatGPT
// call for many lifters from shared ones, so it would lock valid tokens out.

const MAX_BATCH = 100;
const MAX_BAD_PER_MINUTE = 30;

/**
 * Finds tokens by hash with one query at a time; those arriving meanwhile share the next one. So a
 * flood keeps at most one query busy per worker, and a valid token waits its turn, never refused.
 */
export function tokenFinder<Row extends { token_hash: string }>(query: (hashes: string[]) => Promise<Row[]>) {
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
export function badTokenLimit(now: () => number = Date.now) {
  let minute = 0;
  let count = 0;
  return (): number => {
    const seconds = Math.floor(now() / 1000);
    const current = Math.floor(seconds / 60);
    if (current !== minute) [minute, count] = [current, 0];
    return ++count > MAX_BAD_PER_MINUTE ? 60 - (seconds % 60) : 0;
  };
}
