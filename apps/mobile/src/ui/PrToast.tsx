import { brights, ink, kg, prText, type PrHit, type StoredSet } from "@barpath/core";
import { useEffect, useRef } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { Sticker } from "./Sticker";

const SHOW_MS = 4500;

interface PrToastProps {
  /** The set just logged and the records it beat; null hides the toast. */
  prs: { id: string; name: string; set: StoredSet; prs: PrHit[] } | null;
  /** Distance from the bottom of the screen, to sit above the rest bar. */
  bottom: number;
  onDone: () => void;
}

/** Yellow card that pops up from the bottom when a logged set beats a record. Tap to close. */
export function PrToast({ prs, bottom, onDone }: PrToastProps) {
  const pop = useRef(new Animated.Value(0)).current;
  const id = prs?.id;

  useEffect(() => {
    if (!id) return;
    pop.setValue(0);
    Animated.spring(pop, { toValue: 1, friction: 6, tension: 80, useNativeDriver: true }).start();
    const t = setTimeout(onDone, SHOW_MS);
    return () => clearTimeout(t);
    // onDone is a new closure every render; the timer belongs to the set, not the callback.
  }, [id, pop]);

  if (!prs) return null;
  const transform = [
    { translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [140, 0] }) },
    { rotate: pop.interpolate({ inputRange: [0, 1], outputRange: ["-6deg", "-1.5deg"] }) },
  ];

  return (
    <Animated.View accessibilityLiveRegion="polite" style={[s.wrap, { bottom, transform }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`New record: ${prs.prs.map(prText).join(", ")}. Close`} onPress={onDone} style={s.card}>
        <Sticker accent="orange" style={s.sticker}>
          PR!
        </Sticker>
        <View style={s.body}>
          <Text style={s.name} numberOfLines={1}>
            {prs.name} · {kg(prs.set.weight)} × {prs.set.reps}
          </Text>
          {prs.prs.map((p) => (
            <Text key={p.kind} style={s.line} numberOfLines={1}>
              {prText(p)}
            </Text>
          ))}
        </View>
      </Pressable>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { position: "absolute", left: 16, right: 16 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 14,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: ink.outline,
    backgroundColor: brights.yellow,
    boxShadow: `4px 5px 0 ${ink.outline}`,
  },
  sticker: { alignSelf: "center" },
  body: { flex: 1, gap: 3 },
  name: { fontFamily: fonts.displayBlack, fontSize: 22, lineHeight: 24, textTransform: "uppercase", color: ink.onBright },
  line: { fontFamily: fonts.mono, fontSize: 12, letterSpacing: 0.4, textTransform: "uppercase", color: ink.onBright },
});
