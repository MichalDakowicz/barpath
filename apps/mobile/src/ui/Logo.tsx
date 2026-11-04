import { brights, ink } from "@barpath/core";
import { StyleSheet, Text, View } from "react-native";
import Svg, { G, Rect } from "react-native-svg";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

/** Loaded barbell, side view, tilted like it's mid-lift. Same mark as the web. */
export function Logo({ size = 30, wordmark = true }: { size?: number; wordmark?: boolean }) {
  const { colors } = useTheme();
  return (
    <View accessible accessibilityLabel="Barpath" style={s.row}>
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Rect width={64} height={64} rx={16} fill={brights.orange} />
        <G transform="rotate(-12 32 32)" fill={ink.outline}>
          <Rect x={6} y={29} width={52} height={6} rx={3} />
          <Rect x={17} y={16} width={8} height={32} rx={2.5} />
          <Rect x={11} y={21} width={5} height={22} rx={2} />
          <Rect x={39} y={16} width={8} height={32} rx={2.5} />
          <Rect x={48} y={21} width={5} height={22} rx={2} />
        </G>
      </Svg>
      {wordmark && <Text style={[s.word, { color: colors.fg, fontSize: size * 0.87 }]}>Barpath</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 9 },
  word: { fontFamily: fonts.displayBlack, letterSpacing: 0.5, textTransform: "uppercase" },
});
