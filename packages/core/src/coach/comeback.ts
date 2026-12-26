import { CLAUDE_PROVIDER } from "../claude";
import { BUBBLE_MARKER } from "./bubbles";
import type { PlacedBlock } from "./chatBlocks";
import type { ChatState } from "./chatState";
import type { ChatMessage } from "./client";
import { isLocal, lastIndex } from "./turn";

// The answer to a message whose connection is gone. The server finishes a turn on Claude and saves it all
// the same; other providers stop there. So the saved chat is looked at until the answer is in it.

/** The server ends a turn on Claude after 5.5 minutes; the rest is for saving it. */
const LONGEST_WAIT_MS = 340_000;
/** The id of the last message that failed here. Ids are unique, so users need no slot of their own. */
const FAILED = "barpath.coach.failed";
const NO_ANSWER: Partial<ChatState> = { error: "No answer came to your last message. You can send it again.", retry: "send" };

/** Storage of the device. */
export type Memory = Pick<Storage, "getItem" | "setItem">;

type Patch = Partial<ChatState> | ((s: ChatState) => Partial<ChatState>);

interface ComebackOptions {
  /** How often to look. */
  lookMs: number;
  getState(): ChatState;
  set(patch: Patch): void;
  /** Changes when another message takes over. */
  turn(): number;
  /** Who answers when the message named nobody. */
  current(): string | undefined;
  /** The providers with a key; empty while the keys are not read. */
  connected(): string[];
  storage: Memory | undefined;
  history(): Promise<ChatMessage[]>;
  /** No answer any more: ends the reply on screen with what was shown of it. */
  lost(patch: Partial<ChatState>): void;
  /** The answer is saved: puts it in place of what is on screen. */
  found(saved: ChatMessage[]): Promise<void>;
  loadFailed: Partial<ChatState>;
}

export function createComeback({ lookMs, getState, set, turn, current, connected, storage, history, lost, found, loadFailed }: ComebackOptions) {
  /** Who answers the last message, until when an answer can come, and when the stream last said something. */
  let by: string | undefined;
  let until = 0;
  let heardAt = 0;
  /** The message was written before this chat was opened, maybe on another device: who was asked is not known. */
  let foreign = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const stillWorking = () => (by ?? current()) === CLAUDE_PROVIDER && Date.now() < until;
  /** Whether the server can still be at it. Sending again stops a turn that is being paid for, so not knowing counts as yes. */
  function mayWork(): boolean {
    const unknown = (foreign || (by ?? current()) === undefined) && (!connected().length || connected().includes(CLAUDE_PROVIDER));
    return stillWorking() || (unknown && Date.now() < until);
  }

  function remember(id: string) {
    try {
      storage?.setItem(FAILED, id);
    } catch {
      // storage blocked: after a restart the chat waits for this one again
    }
  }
  function hasFailed(id: string): boolean {
    try {
      return storage?.getItem(FAILED) === id;
    } catch {
      return false;
    }
  }

  function stop() {
    if (timer) clearTimeout(timer);
    timer = null;
  }
  function look(delay = lookMs) {
    stop();
    const mine = setTimeout(async () => {
      const more = await lookOnce();
      if (more && timer === mine) look();
    }, delay);
    timer = mine;
  }

  /** Whether to look again. */
  async function lookOnce(): Promise<boolean> {
    const id = turn();
    const { live, waiting, items } = getState();
    if (!live && !waiting && items.at(-1)?.role !== "user") return false;
    // A stream that still talks needs no help. After the app was in the background it can be dead and not say so.
    if (live && (live.ended || !live.accepted || Date.now() - heardAt < lookMs)) return !live.ended;
    let saved: ChatMessage[];
    try {
      saved = await history();
    } catch {
      if (id !== turn()) return false;
      if (Date.now() < until) return true;
      lost(loadFailed);
      return false;
    }
    if (id !== turn()) return false;
    // All bubbles of an answer are saved at once, so the lifter's message comes last until it is done.
    const last = saved.at(-1);
    if (last?.role !== "user") {
      await found(saved);
      return false;
    }
    if (mayWork() || (live && Date.now() < until)) {
      if (!live && stillWorking()) set({ waiting: true });
      return true;
    }
    remember(last.id);
    lost(NO_ANSWER);
    return false;
  }

  return {
    look,
    stop,
    mayWork,

    /** A message goes out to `provider`. */
    begin(provider: string | undefined) {
      stop();
      by = provider;
      foreign = false;
      heardAt = Date.now();
      until = heardAt + LONGEST_WAIT_MS;
    },
    heard: () => void (heardAt = Date.now()),

    /** The message on screen was refused after the server had saved it: a restart must not wait for it. */
    async failed(content: string) {
      const id = turn();
      const last = await history().then((m) => m.at(-1), () => undefined);
      if (id === turn() && last?.role === "user" && last.content === content) remember(last.id);
    },

    /** The chat was opened on a message without an answer. Nothing is said while it is not known whether one is coming. */
    lookFor(message: ChatMessage, delay: number) {
      if (hasFailed(message.id)) return lost(NO_ANSWER);
      by = undefined;
      foreign = true;
      // This device's clock can be off: never wait longer than a whole turn from now.
      until = Math.min(Date.parse(message.at) || 0, Date.now()) + LONGEST_WAIT_MS;
      if (stillWorking()) set({ waiting: true });
      look(delay);
    },

    /** The lifter writes on while the server works: what they saw of its answer ends here, as a reply they cut off. */
    cut(): { partial?: string; blocks?: PlacedBlock[] } {
      const { waiting, items } = getState();
      const shown = waiting ? items.slice(lastIndex(items, (x) => x.role === "user") + 1).filter(isLocal) : [];
      const last = shown.at(-1);
      if (!last) return {};
      set((s) => ({ items: s.items.map((x) => (x.id === last.id ? { ...x, interrupted: true } : x)) }));
      return {
        partial: shown.map((x) => x.content).join(`\n${BUBBLE_MARKER}\n`),
        blocks: shown.flatMap((x, at) => (x.blocks ?? []).map((block) => ({ at, block }))),
      };
    },
  };
}
