import { brights, onAccent, radius, type Accent } from "@barpath/core";
import { createContext, useContext, type ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../theme/useTheme";

/** Text colour inside an accent card, so Type components inside can read on it. */
const CardInk = createContext<string | null>(null);

export function useCardInk(): string | null {
  return useContext(CardInk);
}

/** Outlined card. With an accent it goes flat bright with a black edge. */
export function Card({ children, accent, style }: { children: ReactNode; accent?: Accent; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const bg = accent ? brights[accent] : colors.surface;
  const border = accent ? colors.shadow : colors.edge;
  return (
    <CardInk.Provider value={accent ? onAccent(accent) : null}>
      <View style={[s.card, { backgroundColor: bg, borderColor: border }, style]}>{children}</View>
    </CardInk.Provider>
  );
}

const s = StyleSheet.create({
  card: {
    borderWidth: 2,
    borderRadius: radius.card,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 18,
    gap: 8,
    overflow: "hidden",
  },
});
