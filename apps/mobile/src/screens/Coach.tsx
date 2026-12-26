import { brights, changeName, changeRefusal, chatOpeners, ink, openChanges, snippet } from "@barpath/core";
import { useCallback, useRef } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View, type TextInputInstance } from "react-native";
import { usePlans } from "../lib/plans";
import { useSets } from "../lib/sets";
import { useAnnounce } from "../lib/useAnnounce";
import { useCoachChat } from "../lib/useCoachChat";
import { useKeyboardHeight } from "../lib/useKeyboardHeight";
import { useThreadScroll } from "../lib/useThreadScroll";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import type { ChatBlockProps } from "../ui/ChatBlock";
import { ChatChips } from "../ui/ChatChips";
import { ChatRows } from "../ui/ChatRows";
import { Composer } from "../ui/Composer";
import { TextButton } from "../ui/TextButton";
import { Body, H2 } from "../ui/Type";

/** Chat with the coach. Replies stream in; a plan the coach puts forward is a card in the turn that brought it. */
export function Coach({ userId, onLift, onSession }: { userId: string } & Pick<ChatBlockProps, "onLift" | "onSession">) {
  const { colors } = useTheme();
  const chat = useCoachChat(userId);
  const { chat: control, rows, items, replying, submit, empty } = chat;
  const plans = usePlans();
  const sets = useSets();
  const input = useRef<TextInputInstance>(null);
  const keyboard = useKeyboardHeight();

  const open = openChanges(rows).filter((c) => changeRefusal(c, plans) === null);
  const { unseen, away, toEnd, place, show, scrollProps } = useThreadScroll(empty ? "" : `${rows.length} ${rows.at(-1)?.key} ${chat.live?.raw.length ?? 0}`, open.map((c) => c.id));
  const waiting = open.find((c) => c.id === away?.id);

  useAnnounce(chat.said);
  useAnnounce(chat.error);
  useAnnounce(chat.notice);
  useAnnounce(replying ? `Replying to: ${snippet(replying.content)}` : null);

  const send = useCallback(
    (text?: string) => {
      submit(text);
      toEnd();
    },
    [submit, toEnd],
  );
  const recover = useCallback(() => {
    control.recover();
    toEnd();
  }, [control, toEnd]);
  const reply = useCallback(
    (id: string) => {
      const item = control.getState().items.find((m) => m.id === id);
      if (item) control.startReply(item);
      input.current?.focus();
    },
    [control],
  );
  const decided = useCallback(() => void control.refreshChanges(), [control]);
  const clear = () =>
    Alert.alert("Clear this chat?", "Your plans, sets and records stay.", [
      { text: "Cancel", style: "cancel" },
      { text: "Clear", style: "destructive", onPress: () => void control.clear() },
    ]);

  return (
    <View style={[s.root, { paddingBottom: keyboard }]}>
      <View style={s.head}>
        <Text accessibilityRole="header" style={[s.title, { color: colors.fg }]}>
          Coach
        </Text>
        {items.length > 0 && <TextButton label="Clear" disabled={chat.busy} onPress={clear} />}
      </View>
      <View style={s.thread}>
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={s.content} {...scrollProps}>
          <ChatRows rows={rows} onPick={send} onReply={reply} onRetry={control.retry} onRecover={recover} onDecided={decided} onPlace={place} onLift={onLift} onSession={onSession} />
          {chat.loading && <Body style={[s.loading, { color: colors.muted }]}>Loading your chat…</Body>}
          {empty && (
            <View style={s.empty}>
              <H2 style={s.ask}>What are we working on?</H2>
              <Body style={{ color: colors.muted }}>The coach reads your sets, records and plan, and changes nothing in your plan without your OK.</Body>
              <ChatChips label="Ways to start" texts={chatOpeners({ plan: plans.find((p) => p.active), sets })} strong onPick={send} />
            </View>
          )}
        </ScrollView>
        {unseen && (
          <Pressable accessibilityRole="button" onPress={toEnd} style={s.newBelow}>
            <Text style={s.newText}>New message ↓</Text>
          </Pressable>
        )}
      </View>
      <View style={s.foot}>
        {waiting && away && (
          <Pressable accessibilityRole="button" accessibilityLabel={`Waiting for you: ${changeName(waiting)}`} onPress={() => show(away.id)} style={[s.waits, { backgroundColor: colors.tint }]}>
            <Text numberOfLines={1} style={[s.waitsText, { color: colors.fg }]}>
              Waiting for you: {changeName(waiting)}
            </Text>
            <Text style={[s.arrow, { color: colors.fg }]}>{away.up ? "↑" : "↓"}</Text>
          </Pressable>
        )}
        <Composer
          input={input}
          draft={chat.draft}
          onDraft={chat.setDraft}
          onSend={() => send()}
          blocked={chat.pending !== null}
          replying={replying}
          onCancelReply={control.cancelReply}
          who={chat.who}
          onWho={chat.choose}
        />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48, paddingLeft: 16, paddingRight: 6 },
  title: { fontFamily: fonts.displayBlack, fontSize: 30, lineHeight: 36, textTransform: "uppercase" },
  thread: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, gap: 10 },
  loading: { alignSelf: "center", marginVertical: "auto" },
  empty: { flexGrow: 1, justifyContent: "center", gap: 14, paddingVertical: 16 },
  ask: { fontFamily: fonts.displayBlack, fontSize: 38, lineHeight: 39 },
  newBelow: { position: "absolute", bottom: 10, alignSelf: "center", minHeight: 44, paddingHorizontal: 18, borderWidth: 2, borderColor: ink.outline, borderRadius: 22, backgroundColor: brights.yellow, justifyContent: "center" },
  newText: { fontFamily: fonts.bodyBold, fontSize: 15, color: ink.onBright },
  foot: { gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
  waits: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44, paddingHorizontal: 14, borderRadius: 12 },
  waitsText: { flex: 1, fontFamily: fonts.bodyBold, fontSize: 15 },
  arrow: { fontFamily: fonts.bodyBold, fontSize: 18 },
});
