import type { ChatClient, ChatState } from "./chatState";
import type { CoachChange } from "./client";
import { lastReply } from "./turn";

// Reading the saved chat and its changes from the server.

interface LoadingOptions {
  client: ChatClient;
  loadErrorText: string;
  getState(): ChatState;
  set(patch: Partial<ChatState> | ((s: ChatState) => Partial<ChatState>)): void;
  /** Changes when another message takes over. */
  turn(): number;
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
  const showChanges = (changes: readonly CoachChange[]) =>
    set((s) => ({ changes, fresh: [...s.fresh, ...changes.filter((c) => c.status === "proposed" && !s.changes.some((x) => x.id === c.id)).map((c) => c.id)] }));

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

  return { load, settle, readChanges, refreshChanges, showChanges, unread };
}
