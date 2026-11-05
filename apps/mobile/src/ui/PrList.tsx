import { kg, kgHalf, PR_LABEL, when, type PrEvent } from "@barpath/core";
import { Linking, StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Badge } from "./Bits";
import { Body } from "./Type";

/** Latest eight PRs, newest first, as open rows (no box around the list). */
export function PrList({ prs }: { prs: PrEvent[] }) {
  const { colors } = useTheme();
  if (!prs.length) return <Body>No PRs yet. Beat any earlier set and it shows up here.</Body>;
  return (
    <View>
      {prs
        .slice(-8)
        .reverse()
        .map((p, i) => (
          <View key={`${p.set.at}-${p.kind}`} style={[s.row, { borderColor: colors.line }, i === 0 && s.first]}>
            <Text style={[s.n, { color: colors.muted }]}>#{prs.length - i}</Text>
            <View style={s.main}>
              <Text style={[s.w, { color: colors.fg }]}>{kgHalf(p.value)} kg</Text>
              <Text style={[s.sub, { color: colors.muted }]}>
                {kg(p.set.weight)} × {p.set.reps} · was {p.previous === null ? "–" : kgHalf(p.previous)}
                {p.set.bodyweight !== undefined && ` · at ${kg(p.set.bodyweight)} kg bw`}
              </Text>
              {p.set.videoUrl && (
                <Text accessibilityRole="link" onPress={() => void Linking.openURL(p.set.videoUrl!)} style={[s.video, { color: colors.fg }]}>
                  ▶ Video
                </Text>
              )}
            </View>
            <View style={s.side}>
              <Badge>{PR_LABEL[p.kind]}</Badge>
              <Text style={[s.sub, { color: colors.muted }]}>{when(p.set.at)}</Text>
            </View>
          </View>
        ))}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: 1.5 },
  first: { paddingTop: 0 },
  n: { fontFamily: fonts.mono, fontSize: 12, width: 30 },
  main: { flex: 1, gap: 2 },
  w: { fontFamily: fonts.displayBlack, fontSize: 26, lineHeight: 26, fontVariant: ["tabular-nums"] },
  sub: { fontFamily: fonts.body, fontSize: 13 },
  video: { fontFamily: fonts.mono, fontSize: 12, letterSpacing: 0.6, textTransform: "uppercase", paddingVertical: 4 },
  side: { alignItems: "flex-end", gap: 4 },
});
