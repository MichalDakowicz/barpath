import { brights, changeGroups, ink, type CoachChange } from "@barpath/core";
import { StyleSheet, Text, View } from "react-native";
import { useLibraryVersion } from "../lib/exercises";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Body } from "./Type";

const MARK = { added: "+", removed: "−", changed: "~" } as const;
const WORD = { added: "Added", removed: "Removed", changed: "Changed" } as const;
const COLOR = { added: brights.green, removed: brights.pink, changed: brights.yellow } as const;

/** Only what a change does to the plan, session by session. */
export function ChangeDiff({ change }: { change: CoachChange }) {
  const { colors } = useTheme();
  // The names of the exercises can come in after the card.
  useLibraryVersion();
  const groups = changeGroups(change);
  if (!groups.length) return <Body style={[s.none, { color: colors.muted }]}>Same exercises and sets, in a new order.</Body>;
  return groups.map((g, i) => (
    <View key={i} style={s.group}>
      <Text style={[s.name, { color: colors.fg }]}>{g.session}</Text>
      {g.lines.map((l, j) => (
        <View
          key={j}
          accessible
          accessibilityLabel={`${WORD[l.kind]}: ${l.name}, ${[l.was, l.now].filter(Boolean).join(" to ")}`}
          style={[s.line, j > 0 && { borderTopWidth: 1, borderColor: colors.line }]}
        >
          <View style={[s.mark, { backgroundColor: COLOR[l.kind] }]}>
            <Text style={s.markText} maxFontSizeMultiplier={1}>
              {MARK[l.kind]}
            </Text>
          </View>
          <View style={s.what}>
            <Body style={s.lift}>{l.name}</Body>
            <View style={s.sets}>
              {l.was && <Body style={[s.was, { color: colors.muted }]}>{l.was}</Body>}
              {l.now && <Body>{l.now}</Body>}
            </View>
          </View>
        </View>
      ))}
    </View>
  ));
}

const s = StyleSheet.create({
  none: { paddingHorizontal: 16 },
  group: { paddingHorizontal: 16, paddingBottom: 12 },
  name: { fontFamily: fonts.display, fontSize: 20, lineHeight: 23, textTransform: "uppercase", marginBottom: 4 },
  line: { flexDirection: "row", gap: 8, paddingVertical: 6 },
  mark: { width: 18, height: 18, marginTop: 3, borderRadius: 5, alignItems: "center", justifyContent: "center" },
  markText: { fontFamily: fonts.monoMedium, fontSize: 14, lineHeight: 18, color: ink.onBright, includeFontPadding: false },
  what: { flex: 1 },
  lift: { fontFamily: fonts.bodyBold },
  sets: { flexDirection: "row", flexWrap: "wrap", columnGap: 10 },
  was: { textDecorationLine: "line-through" },
});
