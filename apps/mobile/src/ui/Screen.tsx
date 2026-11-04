import { StatusBar } from "expo-status-bar";
import type { ReactNode } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../theme/useTheme";

/** App frame: theme background edge to edge, children inside the safe area. */
export function Frame({ children }: { children: ReactNode }) {
  const { scheme, colors } = useTheme();
  return (
    <SafeAreaView style={[s.root, { backgroundColor: colors.bg }]}>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      {children}
    </SafeAreaView>
  );
}

/** Scrolling page body with the 16 px gutter. */
export function Screen({ children }: { children: ReactNode }) {
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
      {children}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 32, gap: 32 },
});
