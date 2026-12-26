import type { ChatState } from "./chatState";
import type { createComeback } from "./comeback";

/** The longest wait before a chat that did not load is asked for again. */
const LOAD_WAIT_MS = 30_000;

interface LookAfterOptions {
  lookMs: number;
  lateReloadMs: number;
  getState(): ChatState;
  load(): Promise<void>;
  /** The chat is not on screen as the server has it. */
  unread(): boolean;
  refreshKeys(): void;
  comeback: Pick<ReturnType<typeof createComeback>, "look" | "lookFor" | "stop">;
}

/** Looks, while a screen is open, after what nothing else brings: a chat that did not load, and the answer to the last message. */
export function createLookAfter({ lookMs, lateReloadMs, getState, load, unread, refreshKeys, comeback }: LookAfterOptions) {
  let visible = true;
  let reload: ReturnType<typeof setTimeout> | undefined;
  /** How often the chat was asked for in vain since the lifter last came to it. */
  let tries = 0;

  function lookAfter() {
    clearTimeout(reload);
    if (!visible) return;
    const { live, waiting, pending, error, retry, items } = getState();
    if (live || waiting) return comeback.look(0);
    if (unread()) {
      reload = setTimeout(() => void loadAgain(), Math.min(lookMs * 2 ** tries++, LOAD_WAIT_MS));
      return;
    }
    const last = items.at(-1);
    if (!pending && error === null && retry === null && last?.role === "user" && !last.unsent) comeback.lookFor(last, lateReloadMs);
  }

  /** Loads after a failed try. What did not come in then either, the keys, is asked for as well. */
  async function loadAgain() {
    await load();
    if (!unread()) refreshKeys();
    lookAfter();
  }

  return {
    lookAfter,
    /** The lifter presses Retry. */
    loadNow() {
      tries = 0;
      void loadAgain();
    },
    visible: () => visible,
    /** The lifter comes to the chat. */
    open() {
      visible = true;
      tries = 0;
    },
    /** They leave it: nothing is looked for any more. A stream goes on. */
    close() {
      visible = false;
      clearTimeout(reload);
      comeback.stop();
    },
  };
}
