import { chatRows, chatView, createCoachChat, createProviderChoice, type CoachChat, type LlmKeyInfo, type ProviderChoice } from "@barpath/core";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { coach } from "./coach";
import { listLlmKeys } from "./llm";

let session: CoachChat | null = null;
let choice: ProviderChoice | null = null;
/** Whose chat it is. */
let owner: string | undefined;

/** Who answers in this session's chat. */
const sessionProviders = (userId: string) => (choice ??= createProviderChoice({ list: listLlmKeys, userId, storage: localStorage }));

/** The settings screen tells an open chat which keys are saved now. */
export const tellProviders = (keys: LlmKeyInfo[]) => choice?.setKeys(keys);

/** The one chat of the signed-in session. It outlives the Coach screen, so a reply keeps streaming while you are elsewhere. */
const sessionChat = (userId: string) => {
  if (owner !== userId) endSessionChat(owner);
  owner = userId;
  return (session ??= createCoachChat({ client: coach, providers: sessionProviders(userId), storage: localStorage, loadErrorText: "Couldn't load your chat. Check your connection and try again." }));
};

/** Ends this user's chat (sign-out): stops its stream and timers. The chat of a user who came after stays. */
export function endSessionChat(userId: string | undefined) {
  if (userId !== owner) return;
  owner = undefined;
  session?.dispose();
  session = null;
  choice = null;
}

/** The coach chat for a screen, over the session's controller. */
export function useCoachChat(userId: string) {
  const chat = sessionChat(userId);
  const state = useSyncExternalStore(chat.subscribe, chat.getState);
  const [draft, setDraft] = useState("");
  const providers = sessionProviders(userId);
  const who = useSyncExternalStore(providers.subscribe, providers.getState);
  useEffect(() => {
    const look = (state: string | null | undefined) => (state === "active" ? chat.resume() : chat.pause());
    look(AppState.currentState);
    const sub = AppState.addEventListener("change", look);
    return () => {
      sub.remove();
      chat.pause();
    };
  }, [chat]);
  useEffect(() => void providers.refresh(), [providers]);
  const submit = useCallback(
    (answer?: string) => {
      if (chat.send(answer ?? draft, answer === undefined) && answer === undefined) setDraft("");
    },
    [chat, draft],
  );
  const rows = useMemo(() => chatRows(state), [state]);
  return { ...state, ...chatView(state), rows, draft, setDraft, submit, chat, who, choose: providers.choose };
}
