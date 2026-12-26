// A note about the lifter holds their own words. The model copies them and code looks them up in what the
// lifter wrote, so nothing the model added ("left" knee, "sometimes") is remembered as theirs.

/** What a note can be about, shown in front of the lifter's words. */
export const NOTE_TOPICS = ["Pain or conditions", "Schedule", "Likes", "Dislikes", "Gym", "Goal"] as const;

export const isNoteTopic = (v: unknown): v is (typeof NOTE_TOPICS)[number] => NOTE_TOPICS.includes(v as (typeof NOTE_TOPICS)[number]);

const QUOTES = "'‘’‚‛`´ʼ\"“”„‟«»";
/** Quotes and full stops a model puts around what it copied. */
const EDGES = new RegExp(`^[\\s${QUOTES}(]+|[\\s${QUOTES}).,;:!?…]+$`, "g");
const ANY_QUOTE = new RegExp(`[${QUOTES}]`, "g");
/** A word as a pattern in which every quote mark stands for all of them: models swap them to stay inside JSON. */
const quotesAlike = (word: string) => word.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&").replace(ANY_QUOTE, `[${QUOTES}]`);

/** The words as they stand in one of the lifter's messages, whole words only; spacing, case and the kind of quote marks may differ. Null when no message has them. */
export function findWords(words: string, messages: readonly string[]): string | null {
  const wanted = words.normalize().replace(EDGES, "").split(/\s+/).filter(Boolean).map(quotesAlike).join("\\s+");
  if (!wanted) return null;
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}]|\\d[.,])${wanted}(?![\\p{L}\\p{N}]|[.,]\\d)`, "iu");
  for (const message of messages) {
    const found = message.normalize().match(pattern);
    if (found) return found[0].replace(/\s+/g, " ");
  }
  return null;
}
