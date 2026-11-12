import { brights, ink, radius, snippet, type ChatItem } from "@barpath/core";
import { useRef } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance, type TextInputInstance } from "react-native";
import { useAnnounce } from "../lib/useAnnounce";
import { useCoachChat } from "../lib/useCoachChat";
import { useKeyboardHeight } from "../lib/useKeyboardHeight";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Eyebrow } from "../ui/Bits";
import { ChangeCard } from "../ui/ChangeCard";
import { BubbleBox, ChatBubble } from "../ui/ChatBubble";
import { CoachQuestion } from "../ui/CoachQuestion";
import { ReplyChip } from "../ui/ReplyChip";
import { TypingDots } from "../ui/TypingDots";
import { Body, Label, Title } from "../ui/Type";

const TOOL_LABEL: Record<string, string> = {
  get_history: "Reading your history",
  get_prs: "Checking your records",
  get_plan: "Reading your plan",
  get_gym: "Checking your gym",
  get_profile: "Reading your profile",
  search_exercises: "Searching exercises",
  propose_plan_change: "Drafting a plan change",
  save_note: "Saving a note",
  update_profile: "Updating your profile",
};

/** Chat with the coach. Replies stream in as separate bubbles; plan changes arrive as cards you accept or reject. */
export function Coach() {
  const { colors } = useTheme();
  const chat = useCoachChat();
  const { items: messages, bubbles, pending: queued, replying } = chat;
  const list = useRef<ScrollViewInstance>(null);
  const input = useRef<TextInputInstance>(null);
  const keyboard = useKeyboardHeight();
  const atBottom = useRef(true);

  useAnnounce(chat.said);
  useAnnounce(chat.error);
  useAnnounce(replying ? `Replying to: ${snippet(replying.content)}` : null);

  const reply = (m: ChatItem) => {
    chat.chat.startReply(m);
    input.current?.focus();
  };
  const quoteOf = (replyTo?: string) => (replyTo ? messages.find((m) => m.id === replyTo)?.content : undefined);
  const blocked = !chat.draft.trim() || queued !== null;

  return (
    <View style={[s.root, { paddingBottom: keyboard }]}>
      <ScrollView
        ref={list}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.content}
        scrollEventThrottle={64}
        onScroll={(e) => {
          const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
          atBottom.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 40;
        }}
        // The keyboard or the reply chip shrinks the list: stay at the bottom if the lifter was there.
        onLayout={() => atBottom.current && list.current?.scrollToEnd({ animated: false })}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
      >
        <View style={s.head}>
          <Eyebrow items={["Coach"]} />
          <Title>Ask your coach</Title>
        </View>
        {messages.length === 0 && !chat.busy && (
          <Label>Ask about your next session, a load for today, or how to move your bench. The coach reads your history, records and plan, and never changes a plan without your OK.</Label>
        )}
        {messages.map((m, i) =>
          m.options && i === messages.length - 1 && !chat.busy ? (
            <CoachQuestion key={m.id} question={m.content} options={m.options} onPick={chat.submit} />
          ) : (
            <ChatBubble key={m.id} message={m} quote={quoteOf(m.replyTo)} onReply={m.id.startsWith("local-") ? undefined : () => reply(m)} onRetry={m.unsent && !chat.busy ? () => chat.chat.retry(m.id) : undefined} />
          ),
        )}
        {bubbles.map((b, i) => (
          <ChatBubble key={`live-${i}`} message={{ role: "assistant", content: b }} />
        ))}
        {chat.typing &&
          (chat.tool ? (
            <BubbleBox role="assistant">
              <Label>{TOOL_LABEL[chat.tool] ?? "Working it out"}…</Label>
            </BubbleBox>
          ) : (
            <TypingDots />
          ))}
        {queued && <ChatBubble message={{ role: "user", content: queued.text }} quote={quoteOf(queued.replyTo)} />}
        {chat.changes.map((c) => (
          <ChangeCard key={c.id} change={c} onDone={() => void chat.chat.load()} />
        ))}
        {chat.error && (
          <View accessibilityLiveRegion="assertive">
            <Body style={s.alert}>{chat.error}</Body>
          </View>
        )}
        {messages.length > 0 && !chat.busy && (
          <Pressable accessibilityRole="button" onPress={() => void chat.chat.clear()} style={s.clear}>
            <Label>Clear chat</Label>
          </Pressable>
        )}
      </ScrollView>

      <View style={[s.bar, { borderColor: colors.edge, backgroundColor: colors.bg }]}>
        {replying && <ReplyChip text={replying.content} onClose={chat.chat.cancelReply} />}
        <View style={s.row}>
          <TextInput
            ref={input}
            value={chat.draft}
            onChangeText={chat.setDraft}
            multiline
            maxLength={2000}
            placeholder="Message your coach"
            placeholderTextColor={colors.muted}
            accessibilityLabel="Message your coach"
            style={[s.input, { borderColor: colors.edge, color: colors.fg, backgroundColor: colors.surface }]}
          />
          <Pressable accessibilityRole="button" accessibilityLabel="Send" disabled={blocked} onPress={() => chat.submit()} style={[s.send, { opacity: blocked ? 0.45 : 1 }]}>
            <Text style={s.sendText}>Send</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, gap: 12 },
  head: { gap: 8, paddingTop: 8 },
  alert: { backgroundColor: brights.yellow, color: ink.onBright, borderWidth: 2, borderColor: ink.outline, borderRadius: 12, padding: 12, fontSize: 15 },
  clear: { alignSelf: "center", padding: 10 },
  bar: { gap: 8, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1 },
  row: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  input: { flex: 1, minHeight: 48, maxHeight: 140, borderWidth: 2, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontFamily: fonts.body, fontSize: 16 },
  send: { height: 48, paddingHorizontal: 18, borderRadius: radius.button, borderWidth: 2, borderColor: ink.outline, backgroundColor: brights.orange, alignItems: "center", justifyContent: "center" },
  sendText: { fontFamily: fonts.bodyBold, fontSize: 16, color: ink.onBright },
});
