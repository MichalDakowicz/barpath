import { radius, snippet, type ChatMessage } from "@barpath/core";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "../theme/useTheme";
import { Button } from "./Button";
import { Body, Label } from "./Type";

/** The bordered shape of a chat message; the lifter's sits right on the tinted fill, the coach's left on the surface. */
export function BubbleBox({ role, children }: { role: ChatMessage["role"]; children: ReactNode }) {
  const { colors } = useTheme();
  return <View style={[s.bubble, role === "user" ? s.user : s.assistant, { borderColor: colors.edge, backgroundColor: role === "user" ? colors.tint : colors.surface }]}>{children}</View>;
}

interface Props {
  message: Pick<ChatMessage, "role" | "content">;
  quote?: string;
  /** Long-press (and the Reply accessibility action) starts a reply to this message. */
  onReply?: () => void;
  /** A lifter message the server never took: shows "Not sent" and a Retry button. */
  onRetry?: () => void;
}

/** One chat bubble, with the message it quotes above its text. */
export function ChatBubble({ message, quote, onReply, onRetry }: Props) {
  const { colors } = useTheme();
  return (
    <View style={[s.wrap, message.role === "user" ? s.user : s.assistant]}>
      <Pressable
        onLongPress={onReply}
        accessibilityHint={onReply ? "Long-press to reply" : undefined}
        accessibilityActions={onReply ? [{ name: "reply", label: "Reply" }] : undefined}
        onAccessibilityAction={(e) => e.nativeEvent.actionName === "reply" && onReply?.()}
      >
        <BubbleBox role={message.role}>
          {quote && (
            <View accessible accessibilityLabel={`In reply to: ${snippet(quote)}`} style={[s.quote, { borderColor: colors.edge }]}>
              <Body style={[s.dim, { color: colors.muted }]}>{snippet(quote)}</Body>
            </View>
          )}
          <Body>{message.content}</Body>
        </BubbleBox>
      </Pressable>
      {onRetry && (
        <View style={s.unsent}>
          <Label>Not sent</Label>
          <Button label="Retry" onPress={onRetry} />
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { maxWidth: "88%", gap: 8 },
  bubble: { borderWidth: 2, borderRadius: radius.card, paddingHorizontal: 14, paddingVertical: 10, gap: 6 },
  user: { alignSelf: "flex-end" },
  assistant: { alignSelf: "flex-start" },
  dim: { fontSize: 14, lineHeight: 20 },
  quote: { borderLeftWidth: 3, paddingLeft: 8 },
  unsent: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 12 },
});
