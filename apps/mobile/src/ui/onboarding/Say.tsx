import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { BubbleBox } from "../ChatBubble";
import { Body } from "../Type";

/** The coach's line in a step: a left-hand bubble. */
export function Say({ children }: { children: ReactNode }) {
  return (
    <View style={s.coach}>
      <BubbleBox role="assistant">
        <Body>{children}</Body>
      </BubbleBox>
    </View>
  );
}

/** What the lifter answered, as a right-hand bubble. */
export function Answer({ text }: { text: string }) {
  return (
    <View style={s.user}>
      <BubbleBox role="user">
        <Body>{text}</Body>
      </BubbleBox>
    </View>
  );
}

const s = StyleSheet.create({
  coach: { maxWidth: "88%", alignSelf: "flex-start" },
  user: { maxWidth: "88%", alignSelf: "flex-end" },
});
