import { llmProviderLabel, LLM_PROVIDERS, type LlmKeyInfo } from "../llm";

/** The provider the server uses when a message names none: the one whose key was saved last. */
export const newestProvider = (keys: readonly LlmKeyInfo[]): string | undefined =>
  keys.reduce<LlmKeyInfo | undefined>((a, k) => (!a || Date.parse(k.updated_at) > Date.parse(a.updated_at) ? k : a), undefined)?.provider;

export interface ProviderState {
  /** The connected providers, in the order the settings list them. */
  options: { id: string; label: string }[];
  /** The one the next message goes to. */
  active: string | undefined;
}

export interface ProviderChoiceOptions {
  list(): Promise<LlmKeyInfo[]>;
  userId: string;
  /** Where the choice is remembered on this device, for each user apart. */
  storage: { getItem(key: string): string | null; setItem(key: string, value: string): void };
}

const rank = (id: string) => {
  const i = LLM_PROVIDERS.findIndex((p) => p.id === id);
  return i < 0 ? LLM_PROVIDERS.length : i;
};

/** Who answers in the chat: the lifter's choice while its key is saved, else the server's own rule. */
export function createProviderChoice({ list, userId, storage }: ProviderChoiceOptions) {
  let keys: LlmKeyInfo[] | null = null;
  const slot = `barpath.coach.provider.${userId}`;
  // Read at once: a message sent before the keys are in must not go to another provider.
  let chosen = remembered();
  let state: ProviderState = { options: [], active: chosen };
  const subs = new Set<() => void>();

  function remembered(): string | undefined {
    try {
      return storage.getItem(slot) ?? undefined;
    } catch {
      return undefined; // storage blocked
    }
  }

  const has = (id: string) => !!keys?.some((k) => k.provider === id);
  // Before the keys are in, the remembered choice still counts: nothing may switch by itself.
  const current = () => (!keys || (chosen && has(chosen)) ? chosen : newestProvider(keys));

  function emit() {
    const options = [...(keys ?? [])].sort((a, b) => rank(a.provider) - rank(b.provider)).map((k) => ({ id: k.provider, label: llmProviderLabel(k.provider) }));
    state = { options, active: current() };
    subs.forEach((f) => f());
  }

  return {
    getState: () => state,
    subscribe(fn: () => void) {
      subs.add(fn);
      return () => void subs.delete(fn);
    },
    current,
    /** The provider picked for a message earlier, unless its key has been removed since. */
    keep: (id: string | undefined) => (id && keys && !has(id) ? current() : id),
    /** The other connected providers, by name, for when `asked` could not answer. */
    others: (asked: string | undefined) => state.options.filter((o) => o.id !== (asked ?? (keys ? newestProvider(keys) : undefined))).map((o) => o.label),

    /** Takes the saved keys as the settings screen just read them. */
    setKeys(next: LlmKeyInfo[]) {
      keys = next;
      emit();
    },

    async refresh() {
      try {
        keys = await list();
        emit();
      } catch {
        // Offline: keep what was known.
      }
    },

    choose(id: string) {
      chosen = id;
      try {
        storage.setItem(slot, id);
      } catch {
        // storage blocked: kept until the app closes
      }
      emit();
    },
  };
}

export type ProviderChoice = ReturnType<typeof createProviderChoice>;
