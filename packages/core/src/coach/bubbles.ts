/** The coach puts a line with only this between chat bubbles. */
export const BUBBLE_MARKER = "|||";

const isMarker = (line: string) => line.trim() === BUBBLE_MARKER;
const isMarkerStart = (line: string) => line.trim() !== "" && BUBBLE_MARKER.startsWith(line.trim());

/** The bubbles of a finished text: split on the marker, trimmed, empty ones dropped. */
export function splitBubbles(text: string): string[] {
  const out: string[] = [];
  let cur: string[] = [];
  const flush = () => {
    const b = cur.join("\n").trim();
    if (b) out.push(b);
    cur = [];
  };
  for (const line of text.split("\n")) {
    if (isMarker(line)) flush();
    else cur.push(line);
  }
  flush();
  return out;
}

/**
 * A text that is still streaming: `done` bubbles are closed by a marker, `open` is the one still
 * being written (empty right after a marker). A half-arrived marker is never part of `open`.
 */
export function streamBubbles(text: string): { done: string[]; open: string } {
  const lines = text.split("\n");
  const last = lines[lines.length - 1]!;
  const tail = isMarkerStart(last) && !isMarker(last) ? lines.slice(0, -1) : lines;
  const at = tail.map(isMarker).lastIndexOf(true);
  const done = splitBubbles(tail.slice(0, at + 1).join("\n"));
  const open = tail.slice(at + 1).join("\n").trim();
  return { done, open };
}

const SENTENCE_END = /[.!?…]+["')\]]*(?=\s)/g;

/**
 * Where to cut a bubble the lifter interrupted. `from` is how much of it they had seen; the coach
 * finishes its sentence, but never more than `maxExtra` characters further. Null while the sentence
 * is still running.
 */
export function interruptCut(bubble: string, from: number, maxExtra = 200): string | null {
  SENTENCE_END.lastIndex = Math.max(0, from);
  const m = SENTENCE_END.exec(bubble);
  if (m) return bubble.slice(0, m.index + m[0].length);
  if (bubble.length - from < maxExtra) return null;
  const hard = bubble.slice(0, from + maxExtra);
  const space = hard.lastIndexOf(" ");
  return (space > from ? hard.slice(0, space) : hard).trimEnd();
}

/**
 * What the lifter keeps of a streaming reply they interrupted: the bubbles on screen (`shown` of
 * them), the last one cut as `interruptCut` says. `from` is how much of the open bubble they had
 * seen when they sent. Null while that sentence is still running; "" when nothing was shown yet.
 */
export function interruptedReply(raw: string, shown: number, from: number): string | null {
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
