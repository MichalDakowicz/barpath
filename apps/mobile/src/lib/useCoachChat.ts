import { chatRows, chatView, createCoachChat, createProviderChoice, type CoachChat, type ProviderChoice } from "@barpath/core";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { coach } from "./coach";
import { listLlmKeys } from "./llm";
import { supabase } from "./supabase";

let session: CoachChat | null = null;
let choice: ProviderChoice | null = null;

/** Who answers in this session's chat; the settings screen tells it when the saved keys change. */
export const sessionProviders = () =>
  (choice ??= createProviderChoice({ list: listLlmKeys, userId: async () => (await supabase.auth.getSession()).data.session?.user.id, storage: localStorage }));

/** The one chat of the signed-in session. It outlives the Coach screen, so a reply keeps streaming while you are elsewhere. */
const sessionChat = () => (session ??= createCoachChat({ client: coach, providers: sessionProviders(), loadErrorText: "Couldn't load your chat. Check your connection and try again." }));

/** Ends the session's chat (sign-out): stops its stream and timers. */
export function endSessionChat() {
  session?.dispose();
  session = null;
  choice = null;
}

/** The coach chat for a screen, over the session's controller. */
export function useCoachChat() {
  const chat = sessionChat();
  const state = useSyncExternalStore(chat.subscribe, chat.getState);
  const [draft, setDraft] = useState("");
  const providers = sessionProviders();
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
