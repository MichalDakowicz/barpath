import { bubbleCount, type Live } from "./turn";

interface RevealOptions {
  /** How long the typing dots show before the next bubble appears. */
  revealMs: number;
  live(): Live | null;
  /** Changes when another message takes over. */
  turn(): number;
  /** Puts the next bubble on screen. */
  next(): void;
}

/** Bubbles appear one at a time: the typing dots show while the next one waits. */
export function createReveal({ revealMs, live, turn, next }: RevealOptions) {
  let timer: { key: string; id: ReturnType<typeof setTimeout> } | null = null;

  /** Called after every change: starts, keeps or ends the wait for the next bubble. */
  function reveal() {
    const l = live();
    const shown = l?.shown ?? 0;
    const key = l && shown < bubbleCount(l.raw) ? `${turn()}:${shown}:${bubbleCount(l.raw)}` : null;
    if (timer?.key === key) return;
    stop();
    if (!key) return;
    const id = setTimeout(() => {
      timer = null;
      next();
    }, shown === 0 ? 0 : revealMs);
    timer = { key, id };
  }
  function stop() {
    if (timer) clearTimeout(timer.id);
    timer = null;
  }
  return { reveal, stop };
}
