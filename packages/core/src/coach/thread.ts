import { isAdjustmentSummary } from "../adjust";
import type { ChatBlock } from "./chatBlocks";
import type { ChatState } from "./chatState";
import type { CoachChange } from "./client";
import { suggestedReplies } from "./openers";
import { coachToolLabel } from "./toolLabels";
import { bubbleCount, isLocal, lastIndex, liveBlocks, visibleBubbles, type ChatItem } from "./turn";

// The chat as rows from top to bottom: messages, and each change under the turn that made it. A change
// carries no link to its turn, only the time it was saved, so the times decide.

/** `lead` marks the first coach row of a turn, the one with the "C"; `enter` a row that has just come in. */
export type ChatRow =
  | { kind: "day"; key: string; label: string }
  | { kind: "message"; key: string; item: ChatItem; quote?: string; lead: boolean; enter: boolean; retry: boolean }
  | { kind: "question"; key: string; item: ChatItem; lead: boolean }
  /** A picture under the bubble before it. Its key stays when the saved reply takes the streamed one's place. */
  | { kind: "block"; key: string; block: ChatBlock; enter: boolean }
  | { kind: "change"; key: string; change: CoachChange; lead: boolean; enter: boolean; alone: boolean }
  /** Settled changes from before the loaded chat, together on one line. */
  | { kind: "earlier"; key: string; changes: CoachChange[] }
  | { kind: "live"; key: string; text: string; lead: boolean }
  | { kind: "typing"; key: string; /** What the coach is doing, when that is known. */ label: string | null; lead: boolean }
  /** News about who answers. */
  | { kind: "note"; key: string; text: string; retry: boolean }
  | { kind: "error"; key: string; text: string; retry: boolean }
  | { kind: "replies"; key: string; replies: readonly string[] };

/** What a lifter message started: the message and everything up to the next one. The oldest turn can miss its message. */
interface Turn {
  user: ChatItem | null;
  items: ChatItem[];
  changes: CoachChange[];
  /** Changes no turn made, which come after this one. */
  after: CoachChange[];
}

/** The server stamps messages and changes with two clocks. */
const SKEW_MS = 5_000;
/** The longest a turn can run before its answer is saved. */
const TURN_MS = 6 * 60_000;

const time = (x: { at: string }) => Date.parse(x.at);

function turnsOf(items: readonly ChatItem[]): Turn[] {
  const turns: Turn[] = [];
  for (const item of items) {
    if (item.role === "user" || !turns.length) turns.push({ user: item.role === "user" ? item : null, items: [], changes: [], after: [] });
    if (item.role !== "user") turns.at(-1)!.items.push(item);
  }
  return turns;
}

const startOf = (t: Turn) => (t.user ? time(t.user) : time(t.items[0]!) - TURN_MS);

/** Index of the last turn that had started by `at`; -1 when the change is older than every turn. Messages not reloaded from the server carry this device's clock, so they don't count. */
const lastStarted = (turns: readonly Turn[], at: number): number => lastIndex(turns, (t) => !(t.user && isLocal(t.user)) && startOf(t) <= at);

/** The turn during which the coach made the change; -1 when that turn isn't loaded. */
function turnOf(turns: readonly Turn[], change: CoachChange): number {
  const at = time(change);
  const i = lastStarted(turns, at);
  const next = turns[i + 1];
  if (!next) return i;
  const saved = turns[i]?.items.filter((x) => !isLocal(x)).at(-1);
  // An answer is saved after its changes, so one made later comes from the turn that follows.
  if (saved && at <= time(saved)) return i;
  if (!next.user || !isLocal(next.user)) return (saved || i < 0) && startOf(next) - at <= SKEW_MS ? i + 1 : i;
  if (saved ? at - time(saved) <= SKEW_MS : at < time(next.user) - SKEW_MS) return i;
  let made = i;
  for (let j = i + 1; j < turns.length; j++) {
    const { user } = turns[j]!;
    // A message the server never took made nothing.
    if (user && !user.unsent && (made === i || time(user) <= at)) made = j;
  }
  return made;
}

const isOpen = (c: CoachChange) => c.status === "proposed";
const isDead = (c: CoachChange) => c.status === "rejected" || c.status === "undone";

const dayStart = (at: number) => new Date(at).setHours(0, 0, 0, 0);
const thisYear = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });
const otherYear = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

function dayTitle(day: number, now: Date): string {
  // Rounded: a day is 23 or 25 hours long when the clocks change.
  const ago = Math.round((dayStart(now.getTime()) - day) / 864e5);
  if (ago <= 0) return "Today";
  if (ago === 1) return "Yesterday";
  return (new Date(day).getFullYear() === now.getFullYear() ? thisYear : otherYear).format(day);
}

export type ThreadState = Pick<ChatState, "items" | "changes" | "live" | "pending" | "tool" | "waiting" | "notice" | "error" | "retry" | "fresh">;

/** Every row of the chat, in reading order. */
export function chatRows(s: ThreadState, now = new Date()): ChatRow[] {
  const turns = turnsOf(s.items);
  const busy = s.live !== null || s.waiting;
  const live = busy ? lastIndex(turns, (t) => !t.user?.unsent) : -1;
  const old: CoachChange[] = [];
  for (const c of [...s.changes].sort((a, b) => time(a) - time(b))) {
    const own = c.kind === "plan" && isAdjustmentSummary(c.summary);
    const i = own ? lastStarted(turns, time(c)) : turnOf(turns, c);
    if (i < 0) old.push(c);
    else if (own) turns[i]!.after.push(c);
    // The card of a reply still being written waits for its end: bubbles would push it down.
    else if (i !== live) turns[i]!.changes.push(c);
  }

  const rows: ChatRow[] = [];
  const quoted = new Map(s.items.map((x) => [x.id, x.content]));
  let day = -Infinity;
  let lead = true;
  const divide = (at: number) => {
    const d = dayStart(at);
    if (!(d > day)) return;
    day = d;
    rows.push({ kind: "day", key: `day-${d}`, label: dayTitle(d, now) });
  };
  const first = () => {
    const was = lead;
    lead = false;
    return was;
  };
  const change = (c: CoachChange, alone: boolean) => {
    if (alone) divide(time(c));
    rows.push({ kind: "change", key: c.id, change: c, lead: !alone && first(), enter: s.fresh.includes(c.id), alone });
  };

  const earlier = old.filter((c) => !isOpen(c) && !isDead(c));
  if (earlier.length) rows.push({ kind: "earlier", key: "earlier", changes: earlier });
  for (const c of old.filter(isOpen)) change(c, true);

  const last = s.items.at(-1);
  const failed = s.retry === "send" ? s.items.filter((x) => x.role === "user").at(-1) : undefined;
  const show = (blocks: readonly ChatBlock[] | undefined, enter: boolean) => blocks?.forEach((block) => rows.push({ kind: "block", key: `block-${block.id}`, block, enter }));
  const say = (item: ChatItem) => {
    divide(time(item));
    if (item.options && item === last && !busy && !s.pending) rows.push({ kind: "question", key: item.id, item, lead: first() });
    // The failed message has its Retry on the line below it.
    else rows.push({ kind: "message", key: item.id, item, quote: item.replyTo && quoted.get(item.replyTo), lead: item.role === "assistant" && first(), enter: item.enter === true, retry: !!item.unsent && !busy && item !== failed });
    show(item.blocks, false);
  };

  turns.forEach((t, i) => {
    const next = turns[i + 1]?.user;
    // A message sent again after its answer failed is on the server twice.
    const again = t.user && next?.content === t.user.content && !t.user.unsent && !t.items.length && !t.changes.length && !t.after.length;
    if (t.user && !again) {
      lead = true;
      say(t.user);
    }
    t.items.forEach(say);
    if (i === live) liveRows();
    for (const c of t.changes) change(c, false);
    for (const c of t.after) change(c, true);
  });
  if (busy && live < 0) liveRows();

  function liveRows() {
    const type = (label: string | null) => rows.push({ kind: "typing", key: "typing", label, lead: first() });
    if (!s.live) return type("Still working on your answer");
    const { live } = s;
    const { raw, shown, ended } = live;
    visibleBubbles(raw, shown).forEach((text, i) => {
      rows.push({ kind: "live", key: `live-${i}`, text, lead: first() });
      show(liveBlocks(live, i), true);
    });
    if (shown >= bubbleCount(raw) && !ended) type(s.tool && coachToolLabel(s.tool));
  }

  if (s.pending) rows.push({ kind: "message", key: "pending", item: { id: "local-pending", role: "user", content: s.pending.text, at: "" }, quote: s.pending.replyTo && quoted.get(s.pending.replyTo), lead: false, enter: true, retry: false });
  if (s.notice !== null && !busy && !s.pending) rows.push({ kind: "note", key: "note", text: s.notice, retry: s.error === null && s.retry !== null });
  if (s.error !== null) rows.push({ kind: "error", key: "error", text: s.error, retry: s.retry !== null });
  else if (!busy && !s.pending && s.retry === null && last?.role === "assistant" && !last.options) {
    const { changes, after } = turns.at(-1)!;
    const replies = suggestedReplies(changes.at(-1), now);
    // Below a card the coach did not make they would seem to be about that one.
    if (replies.length && !after.length) rows.push({ kind: "replies", key: "replies", replies });
  }
  return rows;
}

/** The proposals still waiting for an answer, in the order they stand in the chat. */
export const openChanges = (rows: readonly ChatRow[]): CoachChange[] => rows.flatMap((r) => (r.kind === "change" && isOpen(r.change) ? [r.change] : []));
