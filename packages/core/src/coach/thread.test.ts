import { describe, expect, it } from "vitest";
import type { CoachChange } from "./client";
import { chatRows, openChanges, type ThreadState } from "./thread";
import type { ChatItem } from "./turn";

const NOW = new Date(2026, 11, 26, 18, 0);
/** `min` minutes before now. */
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000).toISOString();
const me = (id: string, min: number, over: Partial<ChatItem> = {}): ChatItem => ({ id, role: "user", content: `text of ${id}`, at: ago(min), ...over });
const coach = (id: string, min: number, over: Partial<ChatItem> = {}): ChatItem => ({ id, role: "assistant", content: `text of ${id}`, at: ago(min), ...over });
const plan = (id: string, min: number, over: Partial<CoachChange> = {}): CoachChange => ({ id, kind: "plan", status: "proposed", summary: "New plan: X", planId: null, before: { activePlanId: null }, after: { name: "X", trainingDays: [1], sessions: [] }, at: ago(min), updatedAt: ago(min), ...over });
const state = (items: ChatItem[], changes: CoachChange[] = [], over: Partial<ThreadState> = {}): ThreadState => ({ items, changes, live: null, pending: null, tool: null, waiting: false, notice: null, error: null, retry: null, fresh: [], ...over });
const live = { raw: "", shown: 0, ended: false, accepted: true, blocks: [] };

/** The rows as short names, days and suggested replies left out; "C " marks the one with the coach's sign. */
const order = (s: ThreadState) =>
  chatRows(s, NOW).flatMap((r) => {
    const name = r.kind === "message" || r.kind === "question" ? r.item.id : r.kind === "change" ? r.change.id : r.kind === "earlier" ? `earlier:${r.changes.map((c) => c.id)}` : r.kind;
    return r.kind === "day" || r.kind === "replies" ? [] : [("lead" in r && r.lead ? "C " : "") + name];
  });

describe("where a change stands", () => {
  // Bug: cards hang below the last message, far from the answer that brought them.
  it("puts each change under the answer of the turn that made it, also two in one turn", () => {
    const items = [me("u1", 60), coach("a1", 58), coach("a2", 58), me("u2", 30), coach("a3", 29)];
    expect(order(state(items, [plan("late", 58.2), plan("first", 59)]))).toEqual(["u1", "C a1", "a2", "first", "late", "u2", "C a3"]);
  });

  // Bug: an interrupted turn has its card before its text or no text at all, and the card slides to the next answer.
  it("keeps the change of an interrupted turn in that turn, with and without saved text", () => {
    expect(order(state([me("u1", 10), coach("cut", 8), me("u2", 7.99), coach("a", 7)], [plan("p", 9)]))).toEqual(["u1", "C cut", "p", "u2", "C a"]);
    expect(order(state([me("u1", 10), me("u2", 9.98), coach("a", 7)], [plan("p", 9.99)]))).toEqual(["u1", "C p", "u2", "C a"]);
  });

  // Bug: the database clock is a moment behind the function's, and the card jumps to the turn before.
  it("allows for two clocks that differ by seconds", () => {
    expect(order(state([me("u1", 10), coach("a1", 9), me("u2", 5), coach("a2", 4)], [plan("p", 5.05)]))).toEqual(["u1", "C a1", "u2", "C a2", "p"]);
  });

  // Bug: the phone's clock is an hour off, and a card of the message just sent lands in an old turn or on top.
  it("does not trust this device's clock over the server's", () => {
    const items = [me("u1", 10), coach("a1", 9), me("local-1", 70), coach("local-2", 70)];
    expect(order(state(items, [plan("p", 1), plan("old", 9.5)], { error: "Broken", retry: "send" }))).toEqual(["u1", "C a1", "old", "local-1", "C local-2", "p", "error"]);
  });

  it("does not hang a change on a message the server never took", () => {
    expect(order(state([me("u1", 10), coach("a1", 9), me("local-1", 5, { unsent: {} })], [plan("p", 1)]))).toEqual(["u1", "C a1", "p", "local-1"]);
  });

  // Bug: the oldest message is cut off by the 60-message limit, and its card goes to the top as if it were older.
  it("knows the turn whose first message is no longer loaded", () => {
    expect(order(state([coach("a0", 50), me("u1", 40)], [plan("p", 52)]))).toEqual(["C a0", "p", "u1"]);
  });

  // Bug: a cleared chat still opens on a pile of old cards, or an open proposal can't be found any more.
  it("folds older settled changes into one line, keeps older proposals and drops what was turned down", () => {
    const changes = [plan("open", 300), plan("done", 400, { status: "applied" }), plan("done2", 500, { status: "applied" }), plan("no", 450, { status: "rejected" })];
    expect(order(state([me("u1", 10)], changes))).toEqual(["earlier:done2,done", "open", "u1"]);
    expect(order(state([], changes))).toEqual(["earlier:done2,done", "open"]);
  });

  // Bug: a weekly set change, made on Today, looks like the coach's answer to whatever was asked last.
  it("lets a weekly set change stand on its own after the turn it falls in", () => {
    const weekly = plan("w", 8.5, { summary: "Sets a week, bench up 1 (week 2026-12-21)", planId: "p", before: [], after: [] });
    expect(order(state([me("u1", 9), coach("a1", 8), me("u2", 2), coach("a2", 1)], [weekly]))).toEqual(["u1", "C a1", "w", "u2", "C a2"]);
  });

  // Bug: the card shows while the text still comes in, and every new bubble pushes it down.
  it("holds the card of a reply back until the reply is there", () => {
    const items = [me("u1", 9), coach("a1", 8), me("local-1", 1)];
    const changes = [plan("old", 8.5), plan("new", 0.5)];
    expect(order(state(items, changes, { live: { ...live, raw: "One. ||| Two.", shown: 1 } }))).toEqual(["u1", "C a1", "old", "local-1", "C live"]);
    expect(order(state(items, changes, { waiting: true }))).toEqual(["u1", "C a1", "old", "local-1", "C typing"]);
    expect(order(state([...items.slice(0, 2), me("u2", 1), coach("a2", 0.2)], changes))).toEqual(["u1", "C a1", "old", "u2", "C a2", "new"]);
  });
});

describe("the rest of the thread", () => {
  // Bug: a failed answer that was asked for again shows the question twice after a reload.
  it("shows a message once when it was sent again without an answer in between", () => {
    const same = { content: "bench?" };
    expect(order(state([me("u1", 9, same), me("u2", 8, same), coach("a", 7)]))).toEqual(["u2", "C a"]);
    expect(order(state([me("u1", 9, same), coach("a", 8), me("u2", 7, same)]))).toEqual(["u1", "C a", "u2"]);
  });

  // Bug: a day divider for every message, or a second "Today" because this device's clock is behind.
  it("names each day once", () => {
    const items = [me("u0", 60 * 24 * 400), me("u1", 60 * 24 * 3), me("u2", 60 * 24), coach("a", 60 * 24 - 1), me("u3", 5), me("local-1", 60 * 24)];
    expect(chatRows(state(items), NOW).flatMap((r) => (r.kind === "day" ? [r.label] : []))).toEqual(["Fri, 21 Nov 2025", "Wed 23 Dec", "Yesterday", "Today"]);
  });

  // Bug: two Retry buttons for one failure, or none on an older message that was never sent.
  it("offers one Retry per failed message", () => {
    const items = [me("local-1", 9, { unsent: {} }), me("local-2", 1, { unsent: {} })];
    const rows = chatRows(state(items, [], { error: "Broken", retry: "send" }), NOW);
    expect(rows.flatMap((r) => (r.kind === "message" || r.kind === "error" ? [r.retry] : []))).toEqual([true, false, true]);
  });

  // Bug: suggestions about a plan stay under a chat that has moved on, or under a weekly set change below it.
  it("suggests replies only under the turn that brought the plan", () => {
    const has = (s: ThreadState) => chatRows(s, NOW).some((r) => r.kind === "replies");
    const items = [me("u1", 9), coach("a1", 8)];
    expect(has(state(items, [plan("p", 8.5)]))).toBe(true);
    expect(has(state([...items, me("u2", 5), coach("a2", 4)], [plan("p", 8.5)]))).toBe(false);
    expect(has(state([...items, me("u2", 5)], [plan("p", 8.5)], { live }))).toBe(false);
    expect(has(state(items, [plan("p", 8.5), plan("w", 2, { summary: "Sets a week, bench up 1 (week 2026-12-21)", planId: "p", before: [], after: [] })]))).toBe(false);
  });

  // Bugs: a picture jumps to the end of the reply, or moves or is drawn anew when the saved reply takes the place of
  // the streamed one; or it shows up while its bubble is being written, and the text pushes it down.
  it("keeps a picture under its bubble, while the reply comes in and once it is saved", () => {
    const block = { id: "b1", v: 1, component: "x", text: "Bench." };
    const rows = (s: ThreadState) => chatRows(s, NOW).flatMap((r) => (r.kind === "message" ? [r.item.id] : r.kind === "live" ? [r.text] : r.kind === "block" || r.kind === "typing" ? [r.key] : []));
    const coming = (raw: string, ended = false) => rows(state([me("u1", 1)], [], { live: { raw, shown: 2, ended, accepted: true, blocks: [{ at: 1, block }] } }));
    expect(coming("One.\n|||\nTwo is be")).toEqual(["u1", "One.", "Two is be", "typing"]);
    expect(coming("One.\n|||\nTwo.\n|||\n")).toEqual(["u1", "One.", "Two.", "block-b1", "typing"]);
    // Meant for a bubble that never came: it goes under the last one.
    expect(coming("One.", true)).toEqual(["u1", "One.", "block-b1"]);
    expect(rows(state([me("u1", 2), coach("a1", 1), coach("a2", 1, { blocks: [block] }), coach("a3", 1)]))).toEqual(["u1", "a1", "a2", "block-b1", "a3"]);
  });

  it("lists the proposals that wait for an answer", () => {
    const rows = chatRows(state([me("u1", 9), coach("a1", 8)], [plan("p", 8.5), plan("q", 8.4, { status: "applied" })]), NOW);
    expect(openChanges(rows).map((c) => c.id)).toEqual(["p"]);
  });
});
