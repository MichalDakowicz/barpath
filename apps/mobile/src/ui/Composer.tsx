import { brights, ink, snippet, type ChatItem, type ProviderState } from "@barpath/core";
import type { RefObject } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextInputInstance } from "react-native";
import Svg, { Path } from "react-native-svg";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Pills } from "./Pills";
import { ReplyChip } from "./ReplyChip";

interface Props {
  input: RefObject<TextInputInstance | null>;
  draft: string;
  onDraft: (text: string) => void;
  onSend: () => void;
  /** A message already waits for its turn. */
  blocked: boolean;
  replying: ChatItem | null;
  onCancelReply: () => void;
  who: ProviderState;
  onWho: (id: string) => void;
}

/** Where the lifter writes: the field, who answers and the send button in one frame. */
export function Composer({ input, draft, onDraft, onSend, blocked, replying, onCancelReply, who, onWho }: Props) {
  const { colors } = useTheme();
  const off = !draft.trim() || blocked;
  return (
    <View style={[s.frame, { borderColor: colors.edge, backgroundColor: colors.surface }]}>
      {replying && <ReplyChip text={snippet(replying.content)} onClose={onCancelReply} />}
      <TextInput
        ref={input}
        value={draft}
        onChangeText={onDraft}
        multiline
        maxLength={2000}
        placeholder="Message your coach"
        placeholderTextColor={colors.muted}
        accessibilityLabel="Message your coach"
        style={[s.input, { color: colors.fg }]}
      />
      <View style={s.bar}>
        {who.options.length > 1 && <Pills label="Who answers" options={who.options} value={who.active ?? ""} onChange={onWho} bare />}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send"
          accessibilityState={{ disabled: off }}
          disabled={off}
          onPress={onSend}
          style={({ pressed }) => [s.send, off ? { borderColor: "transparent", backgroundColor: colors.line } : s.ready, pressed && s.pressed]}
        >
          <Svg viewBox="0 0 16 16" width={18} height={18}>
            <Path d="M8 14V3M3 8l5-5 5 5" fill="none" stroke={off ? colors.muted : ink.onBright} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  frame: { padding: 8, borderWidth: 2, borderRadius: 24 },
  input: { maxHeight: 168, paddingHorizontal: 8, paddingVertical: 6, fontFamily: fonts.body, fontSize: 16, lineHeight: 24, textAlignVertical: "top" },
  bar: { flexDirection: "row", alignItems: "flex-end", gap: 8, marginTop: 4 },
  send: { width: 44, height: 44, marginLeft: "auto", borderWidth: 2, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  ready: { borderColor: ink.outline, backgroundColor: brights.orange },
  pressed: { transform: [{ scale: 0.95 }] },
});
