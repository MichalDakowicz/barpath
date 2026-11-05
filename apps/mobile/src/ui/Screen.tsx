import { StatusBar } from "expo-status-bar";
import { useRef, type ReactNode, type Ref } from "react";
import { ScrollView, StyleSheet, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../theme/useTheme";
import { ScrollFeedContext, type ScrollFeed } from "./WhenVisible";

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

interface ScreenProps {
  children: ReactNode;
  ref?: Ref<ScrollViewInstance>;
  /** Tighter spacing between sections, for the workout screen. */
  dense?: boolean;
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
}

/** Scrolling page body with the 16 px gutter. */
export function Screen({ children, ref, dense, onScroll }: ScreenProps) {
  const listeners = useRef(new Set<() => void>());
  const feed = useRef<ScrollFeed>({
    subscribe: (l) => {
      listeners.current.add(l);
      return () => listeners.current.delete(l);
    },
  });
  const scrolled = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    listeners.current.forEach((l) => l());
    onScroll?.(e);
  };
  return (
    <ScrollView
      ref={ref}
      keyboardShouldPersistTaps="handled"
      onScroll={scrolled}
      scrollEventThrottle={32}
      contentContainerStyle={[s.content, dense && s.dense]}
    >
      <ScrollFeedContext value={feed.current}>{children}</ScrollFeedContext>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 32, gap: 32 },
  dense: { gap: 20 },
});
