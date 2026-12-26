import type { ChatClient, ChatState } from "./chatState";
import type { ChatMessage, CoachChange } from "./client";
import { lastReply, type ChatItem } from "./turn";

// Reading the saved chat and its changes from the server.

interface LoadingOptions {
  client: ChatClient;
  loadErrorText: string;
  getState(): ChatState;
  set(patch: Partial<ChatState> | ((s: ChatState) => Partial<ChatState>)): void;
  /** Changes when another message takes over. */
  turn(): number;
}

/** The saved messages in place of the ones on screen. What is known stays the same row, and what no longer fits the latest messages stays above them, so that nothing moves. */
function merge(items: ChatItem[], saved: readonly ChatMessage[]): ChatItem[] {
  const known = new Map(items.map((x) => [x.id, x]));
  const from = items.findIndex((x) => x.id === saved[0]?.id);
  return [...items.slice(0, Math.max(0, from)).filter((x) => !x.unsent), ...saved.map((x) => known.get(x.id) ?? x), ...items.filter((x) => x.unsent)];
}

export function createLoading({ client, loadErrorText, getState, set, turn }: LoadingOptions) {
  let asked = 0;
  /** The changes on the server. An answer that a later look has overtaken changes nothing. */
  async function readChanges(): Promise<readonly CoachChange[]> {
    const n = ++asked;
    const changes = await client.changes();
    return n === asked ? changes : getState().changes;
  }
  const fetchAll = () => Promise.all([client.history(), readChanges()]);
  /** The chat is not on screen as the server has it. */
  const unread = () => !getState().loaded || getState().retry === "load";
  const failLoad = () => set({ error: loadErrorText, retry: "load" });

  /** The changes as they are now. The messages stay: a reply may be streaming under them. */
  async function refreshChanges() {
    try {
      showChanges(await readChanges());
    } catch {
      // The ones on screen stay; the next look brings the rest.
    }
  }
  const withChanges = (s: ChatState, changes: readonly CoachChange[]) => ({ changes, fresh: [...s.fresh, ...changes.filter((c) => c.status === "proposed" && !s.changes.some((x) => x.id === c.id)).map((c) => c.id)] });
  const showChanges = (changes: readonly CoachChange[]) => set((s) => withChanges(s, changes));

  let looks = 0;
  /**
   * What came in from elsewhere, messages and changes in one render: a change hangs under the turn that made it, so
   * it needs its message. While a message is on its way, or its error stands, only the changes. Fails silently.
   */
  async function refresh() {
    const id = turn();
    const n = ++looks;
    const quiet = ({ loaded, live, waiting, pending, error, retry } = getState()) => id === turn() && loaded && !live && !waiting && !pending && error === null && retry === null;
    if (!quiet()) return refreshChanges();
    try {
      const [m, c] = await fetchAll();
      set((s) => ({ ...withChanges(s, c), ...(n === looks && quiet(s) && { items: merge(s.items, m) }) }));
    } catch {
      // What is on screen stays; the next look brings the rest.
    }
  }

  async function load() {
    try {
      const [m, c] = await fetchAll();
      // The end of a reply loads too, and what is on its way now is not saved yet.
      const { live, waiting } = getState();
      if (live || waiting) return;
      set((s) => ({ loaded: true, items: [...m, ...s.items.filter((x) => x.unsent)], changes: c, ...(s.retry === "load" && { error: null, retry: null }) }));
    } catch {
      // An error about a message stands: it says more.
      if (!getState().live && getState().retry !== "send") failLoad();
    }
  }

  /** Swaps the streamed reply for what the server saved, in one render. False when another turn took over. */
  async function settle(id: number) {
    try {
      const [m, c] = await fetchAll();
      if (id !== turn()) return false;
      showChanges(c);
      set((s) => ({ loaded: true, items: [...m, ...s.items.filter((x) => x.unsent)], said: lastReply(m), live: null, tool: null }));
    } catch {
      if (id !== turn()) return false;
      failLoad();
      set({ live: null, tool: null });
    }
    return true;
  }

  return { load, settle, readChanges, refresh, refreshChanges, showChanges, unread };
}
