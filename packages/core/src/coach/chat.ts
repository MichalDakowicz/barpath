import { interruptedReply, splitBubbles } from "./bubbles";
import { anotherMayAnswer, coachEventMessage, type ChatMessage, type CoachChange, type CoachEvent } from "./client";
import { llmProviderLabel } from "../llm";
import type { ProviderChoice } from "./providers";
import { SAVING_TOOLS } from "./tools";
import { bubbleCount, lastReply, local, readOfOpen, visibleBubbles, type ChatItem, type Live, type Pending } from "./turn";

/** The part of the coach client the chat needs. */
export interface ChatClient {
  history(): Promise<ChatMessage[]>;
  changes(): Promise<CoachChange[]>;
  clear(): Promise<void>;
  send(message: string, onEvent: (e: CoachEvent) => void, opts?: { provider?: string; signal?: AbortSignal; replyTo?: string; partial?: string; onAccepted?: () => void }): Promise<void>;
}

/** Everything a screen shows. Each change makes a new object. */
export interface ChatState {
  items: ChatItem[];
  changes: CoachChange[];
  live: Live | null;
  pending: Pending | null;
  replying: ChatItem | null;
  tool: string | null;
  error: string | null;
  /** What the coach said in its last reply, for a screen reader. */
  said: string;
}

/** What a screen needs on top of the state: the bubbles of the reply on screen and whether the dots show. */
export function chatView(s: ChatState) {
  const total = s.live ? bubbleCount(s.live.raw) : 0;
  const shown = s.live?.shown ?? 0;
  const drained = s.live?.ended === true && shown >= total;
  return { busy: s.live !== null, bubbles: s.live ? visibleBubbles(s.live.raw, shown) : [], typing: s.live !== null && !drained && shown >= total };
}

export interface CoachChatOptions {
  client: ChatClient;
  loadErrorText: string;
  /** How long the typing dots show before the next bubble of a reply appears. */
  revealMs?: number;
  /** How long after opening the chat to look again when the last saved message is the lifter's. */
  lateReloadMs?: number;
  /** Who answers. Without it the server picks. */
  providers?: Pick<ProviderChoice, "current" | "keep" | "others" | "refresh">;
}

type Reply = { replyTo?: string; partial?: string; provider?: string };

/** An error's words, naming who else could answer when the fault is the provider's. */
function errorText(e: Extract<CoachEvent, { type: "error" }>, others: string[], retry: boolean, provider?: string): string {
  const message = coachEventMessage(e, provider);
  if (!others.length || !anotherMayAnswer(e)) return message;
  return `${message} ${others.join(" or ")} can answer too: switch below and ${retry ? "press Retry" : "send again"}.`;
}

/**
 * The coach chat without a screen: saved messages, the reply as it streams in bubbles, interrupting it
 * and replying to a message. It lives for the whole session, so leaving the screen loses nothing.
 */
export function createCoachChat({ client, loadErrorText, revealMs = 700, lateReloadMs = 3000, providers }: CoachChatOptions) {
  let state: ChatState = { items: [], changes: [], live: null, pending: null, replying: null, tool: null, error: null, said: "" };
  const subs = new Set<() => void>();
  let turn = 0;
  let abort: AbortController | null = null;
  let timer: { key: string; id: ReturnType<typeof setTimeout> } | null = null;
  let late: ReturnType<typeof setTimeout> | null = null;
  let settling = -1;
  let opened = false;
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
  const fetchAll = () => Promise.all([client.history(), client.changes()]);

  async function load() {
    try {
      const [m, c] = await fetchAll();
      set((s) => ({ items: [...m, ...s.items.filter((x) => x.unsent)], changes: c }));
    } catch {
      set({ error: loadErrorText });
    }
  }

  /** Swaps the streamed reply for what the server saved, in one render. False when another turn took over. */
  async function settle(id: number) {
    try {
      const [m, c] = await fetchAll();
      if (id !== turn) return false;
      set((s) => ({ items: [...m, ...s.items.filter((x) => x.unsent)], changes: c, said: lastReply(m) }));
    } catch {
      if (id !== turn) return false;
      set({ error: loadErrorText });
    }
    set({ live: null, tool: null });
    return true;
  }

  /** The provider that was asked has no key any more (removed on another device): says so, and who answers instead. */
  async function keyGone(id: number, asked: string) {
    const gone = `Your ${llmProviderLabel(asked)} key is no longer saved.`;
    set({ error: `${gone} Connect it again on Profile → Coach.` });
    await providers?.refresh();
    const next = providers?.current();
    if (id === turn && next && next !== asked) set({ error: `${gone} ${llmProviderLabel(next)} answers now: press Retry, or connect it again on Profile → Coach.` });
  }

  async function start(text: string, opts: Reply = {}) {
    const id = ++turn;
    const ac = new AbortController();
    abort = ac;
    const provider = providers?.keep(opts.provider);
    const mine = local("user", text, opts.replyTo);
    let failed = false;
    let accepted = false;
    set((s) => ({ error: null, tool: null, live: { raw: "", shown: 0, ended: false, accepted: false }, items: [...s.items, mine] }));
    await client.send(
      text,
      (e) => {
        if (id !== turn) return;
        if (e.type === "text") {
          set({ tool: null });
          setLive((l) => ({ ...l, raw: l.raw + e.delta }));
        } else if (e.type === "tool") set({ tool: e.name });
        else if (e.type === "error") {
          failed = true;
          if (e.detail === "no_key" && provider) return void keyGone(id, provider);
          set({ error: errorText(e, providers?.others(provider) ?? [], !accepted, provider) });
        }
      },
      {
        provider,
        signal: ac.signal,
        replyTo: opts.replyTo,
        partial: opts.partial,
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
    const seen = state.live ? visibleBubbles(state.live.raw, state.live.shown) : [];
    set((s) => ({
      items: [...s.items.map((x) => (x.id === mine.id && !accepted ? { ...x, unsent: opts } : x)), ...seen.map((b) => local("assistant", b))],
      live: null,
      tool: null,
    }));
  }

  // Bubbles appear one at a time: the typing dots show while the next one waits.
  function reveal() {
    const live = state.live;
    const shown = live?.shown ?? 0;
    const key = live && shown < bubbleCount(live.raw) ? `${turn}:${shown}:${bubbleCount(live.raw)}` : null;
    if (timer?.key === key) return;
    if (timer) clearTimeout(timer.id);
    timer = null;
    if (!key) return;
    const id = setTimeout(() => {
      timer = null;
      setLive((l) => ({ ...l, shown: l.shown + 1 }));
    }, shown === 0 ? 0 : revealMs);
    timer = { key, id };
  }

  // The whole reply is in and on screen: show what the server saved.
  function drain() {
    const l = state.live;
    if (l?.ended && l.shown >= bubbleCount(l.raw) && !state.pending && settling !== turn) {
      settling = turn;
      void settle(turn);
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
        if (ok) void start(pending.text, { replyTo: pending.replyTo, provider: pending.provider });
      });
      return;
    }
    if (!live.accepted) return;
    const kept = interruptedReply(live.raw, live.shown, pending.from, tool !== null && SAVING_TOOLS.includes(tool));
    if (kept === null) return;
    abort?.abort();
    set((s) => ({ pending: null, items: [...s.items, ...splitBubbles(kept).map((b) => local("assistant", b))] }));
    void start(pending.text, { replyTo: pending.replyTo, provider: pending.provider, partial: kept });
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

    /** Called whenever a screen opens: loads once, after that only the changes (they are settled on other screens too), and looks again soon when the lifter spoke last (the reply may still be written). */
    resume() {
      const first = !opened;
      opened = true;
      void (first ? load() : client.changes().then((changes) => set({ changes }), () => {})).then(() => {
        const last = state.items.at(-1);
        if (disposed || state.live || state.pending || last?.role !== "user" || last.unsent) return;
        if (late) clearTimeout(late);
        late = setTimeout(() => {
          late = null;
          if (!state.live && !state.pending) void load();
        }, lateReloadMs);
      });
    },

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
        void start(text, { replyTo, provider });
      }
      return true;
    },

    retry(id: string) {
      const m = state.items.find((x) => x.id === id);
      if (!m?.unsent || state.live) return;
      set((s) => ({ items: s.items.filter((x) => x.id !== id) }));
      // A retry is a new press: it goes to whoever is on now.
      void start(m.content, { ...m.unsent, provider: providers?.current() });
    },

    startReply: (m: ChatItem) => set({ replying: m }),
    cancelReply: () => set({ replying: null }),

    async clear() {
      try {
        await client.clear();
        set({ items: [], replying: null });
      } catch {
        set({ error: "Couldn't clear the chat." });
      }
    },

    dispose() {
      abort?.abort();
      if (timer) clearTimeout(timer.id);
      if (late) clearTimeout(late);
      disposed = true;
      subs.clear();
    },
  };
}

export type CoachChat = ReturnType<typeof createCoachChat>;
