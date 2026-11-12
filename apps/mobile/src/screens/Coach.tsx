import { brights, coachEventMessage, ink, radius, streamBubbles, type ChatMessage, type CoachChange } from "@barpath/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from "react-native";
import { coach } from "../lib/coach";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Eyebrow } from "../ui/Bits";
import { ChangeCard } from "../ui/ChangeCard";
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

/** Edge-to-edge Android does not resize for the keyboard, so the chat pads itself by its height. */
function useKeyboardHeight() {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (e) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener("keyboardDidHide", () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}

/** Chat with the coach. Replies stream in; plan changes arrive as cards you accept or reject. */
export function Coach() {
  const { colors } = useTheme();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [changes, setChanges] = useState<CoachChange[]>([]);
  const [draft, setDraft] = useState("");
  const [reply, setReply] = useState<string | null>(null);
  const [tool, setTool] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<ScrollViewInstance>(null);
  const keyboard = useKeyboardHeight();

  const load = useCallback(async () => {
    try {
      const [m, c] = await Promise.all([coach.history(), coach.changes()]);
      setMessages(m);
      setChanges(c);
    } catch {
      setError("Couldn't load your chat. Check your connection and try again.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function send(answer?: string) {
    const text = (answer ?? draft).trim();
    if (!text || reply !== null) return;
    if (answer === undefined) setDraft("");
    setError(null);
    setReply("");
    setMessages((m) => [...m, { id: `local-${Date.now()}`, role: "user", content: text, at: new Date().toISOString() }]);
    let failed = false;
    await coach.send(text, (e) => {
      if (e.type === "text") {
        setTool(null);
        setReply((r) => (r ?? "") + e.delta);
      } else if (e.type === "tool") setTool(e.name);
      else if (e.type === "error") {
        failed = true;
        setError(coachEventMessage(e));
      }
    });
    setReply(null);
    setTool(null);
    await load();
    if (failed && answer === undefined) setDraft(text);
  }

  async function clear() {
    try {
      await coach.clear();
      setMessages([]);
    } catch {
      setError("Couldn't clear the chat.");
    }
  }

  const live = reply === null ? { done: [] as string[], open: "" } : streamBubbles(reply);
  const liveBubbles = live.open ? [...live.done, live.open] : live.done;

  const bubble = (role: "user" | "assistant") => [s.bubble, role === "user" ? s.user : s.assistant, { borderColor: colors.edge, backgroundColor: role === "user" ? colors.tint : colors.surface }];

  return (
    <View style={[s.root, { paddingBottom: keyboard }]}>
      <ScrollView ref={list} keyboardShouldPersistTaps="handled" contentContainerStyle={s.content} onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}>
        <View style={s.head}>
          <Eyebrow items={["Coach"]} />
          <Title>Ask your coach</Title>
        </View>
        {messages.length === 0 && reply === null && (
          <Label>Ask about your next session, a load for today, or how to move your bench. The coach reads your history, records and plan, and never changes a plan without your OK.</Label>
        )}
        {messages.map((m, i) =>
          m.options && i === messages.length - 1 && reply === null ? (
            <View key={m.id} style={[s.ask, { borderColor: colors.edge, backgroundColor: colors.surface }]}>
              <Body style={s.question}>{m.content}</Body>
              <View style={s.tiles}>
                {m.options.map((o) => (
                  <Pressable key={o} accessibilityRole="button" onPress={() => void send(o)} style={[s.tile, { borderColor: colors.edge, backgroundColor: colors.tint }]}>
                    <Text style={[s.tileText, { color: colors.fg }]}>{o}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : (
            <View key={m.id} style={bubble(m.role)}>
              <Body>{m.content}</Body>
            </View>
          ),
        )}
        {liveBubbles.map((b, i) => (
          <View key={i} style={bubble("assistant")}>
            <Body>{b}</Body>
          </View>
        ))}
        {reply !== null && !live.open && (
          <View style={bubble("assistant")}>
            <Label>{tool ? (TOOL_LABEL[tool] ?? "Working it out") : "Thinking"}…</Label>
          </View>
        )}
        {changes.map((c) => (
          <ChangeCard key={c.id} change={c} onDone={() => void load()} />
        ))}
        {error && <Body style={s.alert}>{error}</Body>}
        {messages.length > 0 && reply === null && (
          <Pressable accessibilityRole="button" onPress={() => void clear()} style={s.clear}>
            <Label>Clear chat</Label>
          </Pressable>
        )}
      </ScrollView>

      <View style={[s.bar, { borderColor: colors.edge, backgroundColor: colors.bg }]}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          multiline
          maxLength={2000}
          placeholder="Message your coach"
          placeholderTextColor={colors.muted}
          accessibilityLabel="Message your coach"
          style={[s.input, { borderColor: colors.edge, color: colors.fg, backgroundColor: colors.surface }]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send"
          disabled={!draft.trim() || reply !== null}
          onPress={() => void send()}
          style={[s.send, { opacity: !draft.trim() || reply !== null ? 0.45 : 1 }]}
        >
          <Text style={s.sendText}>Send</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, gap: 12 },
  head: { gap: 8, paddingTop: 8 },
  bubble: { borderWidth: 2, borderRadius: radius.card, paddingHorizontal: 14, paddingVertical: 10, maxWidth: "88%" },
  user: { alignSelf: "flex-end" },
  assistant: { alignSelf: "flex-start" },
  alert: { backgroundColor: brights.yellow, color: ink.onBright, borderWidth: 2, borderColor: ink.outline, borderRadius: 12, padding: 12, fontSize: 15 },
  ask: { borderWidth: 2, borderRadius: radius.card, padding: 14, gap: 12 },
  question: { fontFamily: fonts.bodySemi },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { minHeight: 52, minWidth: 96, paddingHorizontal: 18, borderWidth: 2, borderRadius: radius.button, alignItems: "center", justifyContent: "center" },
  tileText: { fontFamily: fonts.bodyBold, fontSize: 16 },
  clear: { alignSelf: "center", padding: 10 },
  bar: { flexDirection: "row", alignItems: "flex-end", gap: 8, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1 },
  input: { flex: 1, minHeight: 48, maxHeight: 140, borderWidth: 2, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontFamily: fonts.body, fontSize: 16 },
  send: { height: 48, paddingHorizontal: 18, borderRadius: radius.button, borderWidth: 2, borderColor: ink.outline, backgroundColor: brights.orange, alignItems: "center", justifyContent: "center" },
  sendText: { fontFamily: fonts.bodyBold, fontSize: 16, color: ink.onBright },
});
