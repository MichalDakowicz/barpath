import { chatView, createCoachChat, type CoachChat } from "@barpath/core";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { coach } from "./coach";

let session: CoachChat | null = null;

/** The one chat of the signed-in session. It outlives the Coach screen, so a reply keeps streaming while you are elsewhere. */
const sessionChat = () => (session ??= createCoachChat({ client: coach, loadErrorText: "Couldn't load your chat. Check your connection and try again." }));

/** Ends the session's chat (sign-out): stops its stream and timers. */
export function endSessionChat() {
  session?.dispose();
  session = null;
}

/** The coach chat for a screen, over the session's controller. */
export function useCoachChat() {
  const chat = sessionChat();
  const state = useSyncExternalStore(chat.subscribe, chat.getState);
  const [draft, setDraft] = useState("");
  useEffect(() => chat.resume(), [chat]);
  const submit = useCallback(
    (answer?: string) => {
      if (chat.send(answer ?? draft, answer === undefined) && answer === undefined) setDraft("");
    },
    [chat, draft],
  );
  return { ...state, ...chatView(state), draft, setDraft, submit, chat };
}
