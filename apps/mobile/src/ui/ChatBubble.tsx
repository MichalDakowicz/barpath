import { snippet, type ChatItem } from "@barpath/core";
import { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { CoachRow } from "./CoachRow";
import { Enter } from "./Enter";
import { TextButton } from "./TextButton";
import { Body } from "./Type";

interface Props {
  item: Pick<ChatItem, "id" | "role" | "content" | "interrupted" | "unsent">;
  quote?: string;
  lead: boolean;
  enter: boolean;
  /** Long-press (and the Reply accessibility action) starts a reply to this message. */
  onReply?: (id: string) => void;
  /** Sends a message the server never took once more. */
  onRetry?: (id: string) => void;
}

/** One message: the coach's as plain text, the lifter's as a solid bubble on the right. */
export const ChatBubble = memo(function ChatBubble({ item, quote, lead, enter, onReply, onRetry }: Props) {
  const { colors } = useTheme();
  const mine = item.role === "user";
  const text = (
    <Pressable
      onLongPress={onReply && (() => onReply(item.id))}
      accessibilityHint={onReply ? "Long-press to reply" : undefined}
      accessibilityActions={onReply ? [{ name: "reply", label: "Reply" }] : undefined}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === "reply" && onReply?.(item.id)}
      style={mine ? [s.bubble, { backgroundColor: colors.fg }] : undefined}
    >
      {quote && (
        <Text numberOfLines={1} accessibilityLabel={`In reply to: ${snippet(quote)}`} style={[s.quote, mine ? { color: colors.bg, borderColor: colors.bg, opacity: 0.72 } : { color: colors.muted, borderColor: colors.muted }]}>
          {snippet(quote)}
        </Text>
      )}
      {/* Android can draw a text a hair wider than it measured it, which hides the last word of a bubble that fits it exactly. The hair space is that room. */}
      <Body style={mine && [s.mineText, { color: colors.bg }]}>{mine ? `${item.content}\u200A` : item.content}</Body>
    </Pressable>
  );
  if (!mine) {
    return (
      <CoachRow lead={lead} enter={enter}>
        <View>
          {text}
          {item.interrupted && <Text style={[s.note, { color: colors.muted }]}>Interrupted</Text>}
        </View>
      </CoachRow>
    );
  }
  return (
    <Enter on={enter}>
      <View style={s.mine}>
        {text}
        {item.unsent && (
          <View style={s.unsent}>
            <Text style={[s.note, { color: colors.muted }]}>Not sent</Text>
            {onRetry && <TextButton label="Retry" onPress={() => onRetry(item.id)} />}
          </View>
        )}
      </View>
    </Enter>
  );
});

const s = StyleSheet.create({
  mine: { maxWidth: "84%", alignSelf: "flex-end", alignItems: "flex-end", marginTop: 12, marginBottom: 2 },
  bubble: { borderRadius: 20, borderBottomRightRadius: 5, paddingHorizontal: 15, paddingTop: 9, paddingBottom: 10 },
  mineText: { fontFamily: fonts.bodySemi },
  quote: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 20, marginBottom: 4, paddingLeft: 8, borderLeftWidth: 2 },
  note: { fontFamily: fonts.mono, fontSize: 12, lineHeight: 18 },
  unsent: { flexDirection: "row", alignItems: "center" },
});
