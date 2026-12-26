import { radius, type ChatMessage } from "@barpath/core";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useTheme } from "../../theme/useTheme";
import { Body } from "../Type";

/** The bordered shape of a message; the lifter's sits right on the tinted fill, the coach's left on the surface. */
function BubbleBox({ role, children }: { role: ChatMessage["role"]; children: ReactNode }) {
  const { colors } = useTheme();
  const mine = role === "user";
  return (
    <View style={[s.wrap, mine ? s.user : s.coach]}>
      <View style={[s.bubble, mine ? s.user : s.coach, { borderColor: colors.edge, backgroundColor: mine ? colors.tint : colors.surface }]}>{children}</View>
    </View>
  );
}

/** The coach's line in a step: a left-hand bubble. */
export function Say({ children }: { children: ReactNode }) {
  return (
    <BubbleBox role="assistant">
      <Body>{children}</Body>
    </BubbleBox>
  );
}

/** What the lifter answered, as a right-hand bubble. */
export function Answer({ text }: { text: string }) {
  return (
    <BubbleBox role="user">
      <Body>{text}</Body>
    </BubbleBox>
  );
}

const s = StyleSheet.create({
  wrap: { maxWidth: "88%" },
  bubble: { borderWidth: 2, borderRadius: radius.card, paddingHorizontal: 14, paddingVertical: 10, gap: 6 },
  coach: { alignSelf: "flex-start" },
  user: { alignSelf: "flex-end" },
});
