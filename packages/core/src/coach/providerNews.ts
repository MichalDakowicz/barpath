import { llmProviderLabel } from "../llm";
import type { ChatState } from "./chatState";
import { anotherMayAnswer, coachEventMessage, type CoachEvent } from "./client";
import type { ProviderChoice } from "./providers";

// What the chat says about who answers: a provider's error for as long as it is that provider's turn, and
// once, who takes over.

export type Providers = Pick<ProviderChoice, "current" | "keep" | "others" | "refresh" | "choose" | "getState" | "subscribe">;

/** An error's words, naming who else could answer when the fault is the provider's. */
function errorText(e: Extract<CoachEvent, { type: "error" }>, others: string[], provider?: string): string {
  const message = coachEventMessage(e, provider);
  if (!others.length || !anotherMayAnswer(e)) return message;
  return `${message} ${others.join(" or ")} can answer too: switch below and press Retry.`;
}

interface ProviderNewsOptions {
  providers: Providers | undefined;
  getState(): ChatState;
  set(patch: Partial<ChatState>): void;
}

export function createProviderNews({ providers, getState, set }: ProviderNewsOptions) {
  // The error of a provider belongs to it: it goes when another one answers, and names only who is connected.
  let fault: { provider: string | undefined; text: () => string; shown: string } | null = null;
  function show(provider: string | undefined, text: () => string) {
    fault = { provider, text, shown: text() };
    set({ error: fault.shown, retry: "send" });
  }
  /** Shows why `provider` did not answer, with Retry. */
  function blame(e: Extract<CoachEvent, { type: "error" }>, provider: string | undefined) {
    // A lost connection or an ended session is nobody's: it stays whoever is chosen.
    if (e.detail !== "no_key" || !provider) return show(anotherMayAnswer(e) ? provider : undefined, () => errorText(e, providers?.others(provider) ?? [], provider));
    // Removed on another device: the keys read now say who answers instead.
    show(provider, () => `Your ${llmProviderLabel(provider)} key is no longer saved. Connect it again on Profile → Coach.`);
    void providers?.refresh();
  }

  let who = providers?.current();
  /** The lifter picked another provider, or keys were saved or removed. */
  function whoChanged() {
    if (!providers) return;
    const was = who;
    const now = (who = providers.current());
    const keys = providers.getState().options;
    // Without keys the list is empty, and so it is before they are read; then somebody is still chosen.
    const gone = was !== undefined && was !== now && !keys.some((k) => k.id === was) && (keys.length > 0 || !now);
    // From now on that one is the choice, so this is said once.
    if (gone && now) providers.choose(now);
    const mine = fault && getState().error === fault.shown ? fault : null;
    if (mine && (mine.provider === undefined || mine.provider === now)) show(mine.provider, mine.text);
    else if (gone || (was !== now && (mine || getState().notice))) {
      const next = now ? `${llmProviderLabel(now)} answers now.` : "Connect one on Profile → Coach.";
      set({ ...(mine && { error: null }), notice: gone ? `Your ${llmProviderLabel(was)} key is no longer saved. ${next}` : next });
    }
  }
  return { blame, unsubscribe: providers?.subscribe(whoChanged) ?? (() => {}) };
}
