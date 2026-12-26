import { plainText } from "./plainText";

/** The coach puts `|||` between chat bubbles. */
export const BUBBLE_MARKER = "|||";

const MARKER = /\s*\|{3,}\s*/;
const TAGS = /\s*\[(?:interrupted by the lifter|shown: [^\]\n]*)\]/g;

/** Text with a stray tag (added for the model only) taken out. */
export const withoutTag = (text: string): string => text.replace(TAGS, "");

/** The bubbles of a finished text: split on the marker (inline or on its own line), trimmed and in plain words, empty ones dropped. */
export function splitBubbles(text: string): string[] {
  return withoutTag(text)
    .split(MARKER)
    .map((b) => plainText(b.trim()))
    .filter(Boolean);
}

/**
 * A text that is still streaming: `done` bubbles are closed by a marker, `open` is the one still
 * being written (empty right after a marker). A half-arrived marker (a trailing `|` or `||`) is held
 * back, so a bubble never shows it and a closed bubble never changes once it is closed.
 */
export function streamBubbles(text: string): { done: string[]; open: string } {
  const parts = withoutTag(text)
    .replace(/\s*(?<!\|)\|{1,2}$/, "")
    .split(MARKER)
    .map((b) => b.trim());
  return { done: parts.slice(0, -1).filter(Boolean), open: parts.at(-1) ?? "" };
}

const SENTENCE_END = /[.!?…]+["')\]]*/g;

/**
 * Where to cut a bubble the lifter interrupted. `from` is how much of it they had seen; the coach
 * finishes its sentence, but never more than `maxExtra` characters further. A sentence that ends at
 * `from` is finished already. Null while the sentence is still running.
 */
export function interruptCut(bubble: string, from: number, maxExtra = 200): string | null {
  for (const m of bubble.matchAll(SENTENCE_END)) {
    const end = m.index + m[0].length;
    if (end < from) continue;
    // At the very end the next character is unknown; only what the lifter saw up to it counts.
    if (end < bubble.length ? /\s/.test(bubble[end]!) : end === from) return bubble.slice(0, end);
  }
  if (bubble.length - from < maxExtra) return null;
  const hard = bubble.slice(0, from + maxExtra);
  const space = hard.lastIndexOf(" ");
  return (space > from ? hard.slice(0, space) : hard).trimEnd();
}

/**
 * What the lifter keeps of a streaming reply they interrupted: the bubbles on screen (`shown` of
 * them), the last one cut as `interruptCut` says. `from` is how much of the open bubble they had
 * seen when they sent. Null while that sentence is still running, or while a tool that writes data
 * (`busy`) runs; "" when nothing was shown yet.
 */
export function interruptedReply(raw: string, shown: number, from: number, busy = false): string | null {
  if (busy) return null;
  const { done, open } = streamBubbles(raw);
  const all = open ? [...done, open] : done;
  const seen = all.slice(0, shown);
  const last = seen.length - 1;
  const join = (b: string[]) => b.join(`\n${BUBBLE_MARKER}\n`);
  // Waiting for a bubble (typing dots), or the last one on screen is already finished: cut at once.
  if (last < 0 || seen.length < all.length || last < done.length) return join(seen);
  const cut = interruptCut(seen[last]!, from);
  return cut === null ? null : join([...seen.slice(0, last), cut]);
}
