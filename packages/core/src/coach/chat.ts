import { interruptedReply, splitBubbles } from "./bubbles";
import type { PlacedBlock } from "./chatBlocks";
import type { ChatClient, ChatState } from "./chatState";
import { createComeback, type Memory } from "./comeback";
import { createLoading } from "./loading";
import { createLookAfter } from "./lookAfter";
import { createProviderNews, type Providers } from "./providerNews";
import { createReveal } from "./reveal";
import { SAVING_TOOLS } from "./tools";
import { bubbleCount, keptBubbles, lastReply, local, readOfOpen, visibleBubbles, type ChatItem, type Live } from "./turn";

export interface CoachChatOptions {
  client: ChatClient;
  loadErrorText: string;
  /** How long the typing dots show before the next bubble of a reply appears. */
  revealMs?: number;
  /** How long after opening the chat to look again when the last saved message is the lifter's. */
  lateReloadMs?: number;
  /** How often to look for an answer that no stream brings any more. */
  lookMs?: number;
  /** Who answers. Without it the server picks. */
  providers?: Providers;
  /** Where this device remembers the message that failed last. */
  storage?: Memory;
}

type Reply = { replyTo?: string; partial?: string; blocks?: readonly PlacedBlock[]; provider?: string };

/**
 * The coach chat without a screen: saved messages, the reply as it streams in bubbles, interrupting it
 * and replying to a message. It lives for the whole session, so leaving the screen loses nothing.
 */
export function createCoachChat({ client, loadErrorText, revealMs = 700, lateReloadMs = 3000, lookMs = 4000, providers, storage }: CoachChatOptions) {
  let state: ChatState = { loaded: false, items: [], changes: [], live: null, pending: null, replying: null, tool: null, error: null, notice: null, waiting: false, retry: null, fresh: [], said: "" };
  const subs = new Set<() => void>();
  let turn = 0;
  let abort: AbortController | null = null;
  let settling = -1;
  let disposed = false;
  let stepping = false;
  let dirty = false;

  function set(patch: Partial<ChatState> | ((s: ChatState) => Partial<ChatState>)) {
    const p = typeof patch === "function" ? patch(state) : patch;
    if (disposed || !Object.keys(p).length) return;
    state = { ...state, ...p };
    subs.forEach((f) => f());
    step();
  }
  const setLive = (f: (l: Live) => Live) => set((s) => (s.live ? { live: f(s.live) } : {}));
  const { load, settle, readChanges, refresh, refreshChanges, showChanges, unread } = createLoading({ client, loadErrorText, getState: () => state, set, turn: () => turn });
  const { reveal, stop: stopReveal } = createReveal({ revealMs, live: () => state.live, turn: () => turn, next: () => setLive((l) => ({ ...l, shown: l.shown + 1 })) });
  const { blame, unsubscribe } = createProviderNews({ providers, getState: () => state, set });

  /** The bubbles on screen of a reply that stops here, as messages of the thread. */
  const seen = () => (state.live ? keptBubbles(visibleBubbles(state.live.raw, state.live.shown), state.live.blocks) : []);

  const comeback = createComeback({
    lookMs,
    getState: () => state,
    set,
    turn: () => turn,
    current: () => providers?.current(),
    connected: () => providers?.getState().options.map((o) => o.id) ?? [],
    storage,
    history: () => client.history(),
    lost(patch) {
      set((s) => ({ items: [...s.items, ...seen()], live: null, waiting: false, tool: null, ...patch }));
      if (unread()) lookAfter();
    },
    async found(saved) {
      const id = turn;
      const changes = await readChanges().catch(() => state.changes);
      if (id !== turn) return;
      turn++;
      abort?.abort();
      showChanges(changes);
      set((s) => ({ loaded: true, items: [...saved, ...s.items.filter((x) => x.unsent)], said: lastReply(saved), live: null, waiting: false, tool: null }));
    },
    loadFailed: { error: loadErrorText, retry: "load" },
  });
  const { lookAfter, loadNow, visible, open, close } = createLookAfter({ lookMs, lateReloadMs, getState: () => state, load, unread, refreshKeys: () => void providers?.refresh(), comeback });

  async function start(text: string, opts: Reply = {}, enter = true) {
    const id = ++turn;
    const ac = new AbortController();
    abort = ac;
    const provider = providers?.keep(opts.provider);
    const mine: ChatItem = { ...local("user", text, opts.replyTo), ...(enter && { enter }) };
    let failed = false;
    let accepted = false;
    let dropped = false;
    comeback.begin(provider);
    set((s) => ({ error: null, notice: null, retry: null, waiting: false, tool: null, live: { raw: "", shown: 0, ended: false, accepted: false, blocks: [] }, items: [...s.items, mine] }));
    await client.send(
      text,
      (e) => {
        if (id !== turn) return;
        comeback.heard();
        if (e.type === "text") {
          set({ tool: null });
          setLive((l) => ({ ...l, raw: l.raw + e.delta }));
        } else if (e.type === "tool") set({ tool: e.name });
        else if (e.type === "block") setLive((l) => ({ ...l, blocks: [...l.blocks, { at: e.at, block: e.block }] }));
        else if (e.type === "error") {
          failed = true;
          dropped = accepted && e.dropped === true && comeback.mayWork();
          if (!dropped) blame(e, provider);
        }
      },
      {
        provider,
        signal: ac.signal,
        replyTo: opts.replyTo,
        partial: opts.partial,
        blocks: opts.blocks,
        onAccepted: () => {
          accepted = true;
          if (id === turn) setLive((l) => ({ ...l, accepted: true }));
        },
      },
    );
    if (id !== turn) return;
    if (!failed) return setLive((l) => ({ ...l, ended: true }));
    // Nothing the lifter saw or typed is lost: the bubbles shown so far stay, and a message the
    // server never took stays in the thread to retry. Nothing is reloaded over them.
    set((s) => ({
      items: [...s.items.map((x) => (x.id === mine.id && !accepted ? { ...x, unsent: opts } : x)), ...seen()],
      live: null,
      waiting: dropped,
      tool: null,
    }));
    if (dropped) return void (visible() && comeback.look());
    // The coach may have saved a plan before it failed.
    if (accepted) {
      void refreshChanges();
      void comeback.failed(text);
    }
    if (unread()) lookAfter();
  }

  /** Sends a message of the thread once more, to whoever is on now, in place of its failed try. */
  function resend(m: ChatItem) {
    set((s) => {
      const at = s.items.findIndex((x) => x.id === m.id);
      // What came after an answer that broke off belongs to it; after an unsent message stand others.
      return { items: m.unsent ? s.items.filter((x) => x.id !== m.id) : s.items.slice(0, at) };
    });
    void start(m.content, { replyTo: m.replyTo, ...m.unsent, provider: providers?.current() }, false);
  }

  // The whole reply is in and on screen: show what the server saved.
  function drain() {
    const l = state.live;
    if (l?.ended && l.shown >= bubbleCount(l.raw) && !state.pending && settling !== turn) {
      settling = turn;
      void settle(turn).then(() => unread() && lookAfter());
    }
  }

  // A message sent over the coach: once the server has the first one and its sentence is done (and no
  // tool that saves data is running), stop the stream and send the new one with what was seen.
  function interrupt() {
    const { pending, live, tool } = state;
    if (!pending) return;
    const id = turn;
    if (!live || live.ended) {
      // Nothing is streaming any more (the reply finished or failed): no cut needed.
      set({ pending: null });
      settling = id;
      void (live ? settle(id) : Promise.resolve(true)).then((ok) => {
        if (ok) void start(pending.text, { replyTo: pending.replyTo, provider: pending.provider, ...comeback.cut() }, false);
      });
      return;
    }
    if (!live.accepted) return;
    const kept = interruptedReply(live.raw, live.shown, pending.from, tool !== null && SAVING_TOOLS.includes(tool));
    if (kept === null) return;
    abort?.abort();
    const cut = keptBubbles(splitBubbles(kept), live.blocks).map((x, i, all) => (i === all.length - 1 ? { ...x, interrupted: true } : x));
    set((s) => ({ pending: null, items: [...s.items, ...cut] }));
    void start(pending.text, { replyTo: pending.replyTo, provider: pending.provider, partial: kept, blocks: live.blocks }, false);
    // A plan it had already put forward shows under the reply it was cut from.
    void refreshChanges();
  }

  function step() {
    if (stepping) {
      dirty = true;
      return;
    }
    stepping = true;
    do {
      dirty = false;
      reveal();
      drain();
      interrupt();
    } while (dirty && !disposed);
    stepping = false;
  }

  return {
    getState: () => state,
    subscribe(fn: () => void) {
      subs.add(fn);
      return () => void subs.delete(fn);
    },
    load,
    /** After a decision on a card, which other devices see as well. */
    refresh,

    /**
     * Called whenever a screen opens or comes back to the front: loads the chat until it is there, after that
     * what came in from elsewhere. A last message without an answer is looked after until
     * the answer is there or can't come any more.
     */
    resume() {
      open();
      void (unread() ? load() : refresh()).then(lookAfter);
    },

    /** Called when the screen closes or goes to the background: stops looking. A stream goes on. */
    pause: close,

    /** Sends a message, quoting the reply-to message unless it is a tapped answer. False when it was not taken. */
    send(raw: string, withReply = true): boolean {
      const text = raw.trim();
      if (!text || state.pending) return false;
      const replyTo = withReply ? state.replying?.id : undefined;
      // Who answers is decided now, at the press, even when the message has to wait.
      const provider = providers?.current();
      if (state.live) set({ pending: { text, replyTo, provider, from: readOfOpen(state.live) }, replying: null });
      else {
        set({ replying: null });
        void start(text, { replyTo, provider, ...comeback.cut() });
      }
      return true;
    },

    retry(id: string) {
      const m = state.items.find((x) => x.id === id);
      if (m?.unsent && !state.live) resend(m);
    },

    /** The Retry beside an error. */
    recover() {
      if (state.live) return;
      const { retry } = state;
      const last = state.items.filter((x) => x.role === "user").at(-1);
      if (retry === "load") {
        set({ error: null, retry: null });
        loadNow();
      } else if (retry === "send" && last) resend(last);
    },

    startReply: (m: ChatItem) => set({ replying: m }),
    cancelReply: () => set({ replying: null }),

    async clear() {
      try {
        await client.clear();
        // What is still being read from before is of the old chat.
        turn++;
        set({ loaded: true, items: [], replying: null, error: null, notice: null, retry: null });
      } catch {
        set({ error: "Couldn't clear the chat.", retry: null });
      }
    },

    dispose() {
      abort?.abort();
      stopReveal();
      close();
      unsubscribe();
      disposed = true;
      subs.clear();
    },
  };
}

export type CoachChat = ReturnType<typeof createCoachChat>;
