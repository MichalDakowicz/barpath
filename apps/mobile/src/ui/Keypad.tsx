import { brights, ink } from "@barpath/core";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

export type KeypadKey = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "." | "del";

interface KeypadProps {
  /** What's being edited: "Bench · set 2 · kg". */
  title: string;
  /** Step shown on the ± keys: "2.5". */
  step: string;
  decimals: boolean;
  onKey: (k: KeypadKey) => void;
  onStep: (dir: -1 | 1) => void;
  onNext: () => void;
  onHide: () => void;
}

const ROWS: (KeypadKey | "minus" | "plus" | "next")[][] = [
  ["1", "2", "3", "minus"],
  ["4", "5", "6", "plus"],
  ["7", "8", "9", "del"],
  [".", "0", "next"],
];

/** On-screen number pad for the set rows: digits, ± one step, next field. No system keyboard. */
export function Keypad({ title, step, decimals, onKey, onStep, onNext, onHide }: KeypadProps) {
  const { colors } = useTheme();

  function press(k: (typeof ROWS)[number][number]) {
    if (k === "minus") onStep(-1);
    else if (k === "plus") onStep(1);
    else if (k === "next") onNext();
    else onKey(k);
  }

  const label = (k: (typeof ROWS)[number][number]) =>
    k === "minus" ? `−${step}` : k === "plus" ? `+${step}` : k === "next" ? "Next →" : k === "del" ? "⌫" : k;

  return (
    <View style={[s.pad, { backgroundColor: colors.surface, borderColor: colors.edge }]}>
      <View style={s.bar}>
        <Text style={[s.title, { color: colors.muted }]} numberOfLines={1}>
          {title}
        </Text>
        <Pressable accessibilityRole="button" onPress={onHide} hitSlop={10}>
          <Text style={[s.hide, { color: colors.fg }]}>Done</Text>
        </Pressable>
      </View>
      {ROWS.map((row, i) => (
        <View key={i} style={s.row}>
          {row.map((k) => {
            const accent = k === "next";
            const off = k === "." && !decimals;
            return (
              <Pressable
                key={k}
                accessibilityRole="button"
                accessibilityLabel={k === "minus" ? `Minus ${step}` : k === "plus" ? `Plus ${step}` : k === "del" ? "Delete" : label(k)}
                disabled={off}
                onPress={() => press(k)}
                style={({ pressed }) => [
                  s.key,
                  k === "next" && s.wide,
                  {
                    borderColor: accent ? ink.outline : colors.line,
                    backgroundColor: accent ? brights.orange : pressed ? colors.line : colors.bg,
                    opacity: off ? 0.3 : 1,
                  },
                ]}
              >
                <Text style={[k === "minus" || k === "plus" || k === "next" ? s.small : s.digit, { color: accent ? ink.onBright : colors.fg }]}>
                  {label(k)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  pad: { borderTopWidth: 2, paddingHorizontal: 10, paddingTop: 6, paddingBottom: 10, gap: 6 },
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 6, minHeight: 32 },
  title: { flex: 1, fontFamily: fonts.mono, fontSize: 12, letterSpacing: 0.6, textTransform: "uppercase" },
  hide: { fontFamily: fonts.bodyBold, fontSize: 16 },
  row: { flexDirection: "row", gap: 6 },
  key: { flex: 1, height: 52, borderWidth: 1.5, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  wide: { flex: 2.06 },
  digit: { fontFamily: fonts.display, fontSize: 28 },
  small: { fontFamily: fonts.bodyBold, fontSize: 17 },
});
