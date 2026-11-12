import { BUBBLE_MARKER } from "./bubbles";

/** A saved chat row, as far as the model's history is concerned. */
export interface HistoryRow {
  role: "user" | "assistant";
  content: string;
  interrupted?: boolean;
}

/** Appended, for the model only, to a coach message the lifter cut off. */
export const INTERRUPTED_TAG = "[interrupted by the lifter]";

/**
 * The saved chat as the model should see it. Bubbles the coach sent in a row are one message again
 * (joined with the marker, as it wrote them) and a cut-off one says so.
 */
export function modelHistory(rows: HistoryRow[]): { role: "user" | "assistant"; content: string }[] {
  const out: { role: "user" | "assistant"; content: string }[] = [];
  let run: HistoryRow[] = [];
  const flush = () => {
    if (!run.length) return;
    const text = run.map((r) => r.content).join(`\n${BUBBLE_MARKER}\n`);
    out.push({ role: "assistant", content: run.at(-1)!.interrupted ? `${text}\n${INTERRUPTED_TAG}` : text });
    run = [];
  };
  for (const r of rows) {
    if (r.role === "assistant") run.push(r);
    else {
      flush();
      out.push({ role: "user", content: r.content });
    }
  }
  flush();
  return out;
}

/** The lifter's message as the model gets it when they replied to an earlier one (theirs or the coach's). */
export const withQuote = (message: string, quoted: { role: "user" | "assistant"; content: string } | null | undefined): string =>
  quoted ? `(replying to ${quoted.role === "user" ? "my" : "your"} earlier message: "${quoted.content.slice(0, 500)}")\n${message}` : message;
