import { exerciseById, kg, kgHalf, PR_LABEL, when, type PrGroup, type PrHit, type StoredSet } from "@barpath/core";
import { Linking, StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Badge } from "./Bits";
import { Body } from "./Type";

const label = (h: PrHit) => (h.kind === "rep" ? `${h.reps}-rep PR` : PR_LABEL[h.kind]);
const show = (h: PrHit, v = h.value) => (h.kind === "e1rm" ? kgHalf : kg)(v);

interface PrListProps {
  /** Oldest first; shown newest first. */
  groups: PrGroup<StoredSet>[];
  onEdit: (set: StoredSet) => void;
  /** How many to show; 8 by default. */
  limit?: number;
  /** Name the lift on each row (lists that mix lifts). */
  showLift?: boolean;
}

/** PR sets, newest first, as open rows (no box around the list). */
export function PrList({ groups, onEdit, limit = 8, showLift }: PrListProps) {
  const { colors } = useTheme();
  if (!groups.length) return <Body>No PRs yet. Beat any earlier set and it shows up here.</Body>;
  return (
    <View>
      {groups
        .slice(-limit)
        .reverse()
        .map((g, i) => {
          const [lead, ...rest] = g.hits as [PrHit, ...PrHit[]];
          return (
            <View key={g.set.id} style={[s.row, { borderColor: colors.line }, i === 0 && s.first]}>
              <Text style={[s.n, { color: colors.muted }]}>#{groups.length - i}</Text>
              <View style={s.main}>
                {showLift && <Text style={[s.lift, { color: colors.fg }]}>{exerciseById(g.set.exerciseId)?.name ?? g.set.exerciseId}</Text>}
                <Text style={[s.w, { color: colors.fg }]}>{show(lead)} kg</Text>
                <Text style={[s.sub, { color: colors.muted }]}>
                  {kg(g.set.weight)} × {g.set.reps} · {lead.previous === null ? "first record" : `was ${show(lead, lead.previous)}`}
                  {rest.map((h) => ` · ${label(h)} ${show(h)}`).join("")}
                  {g.set.bodyweight !== undefined && ` · at ${kg(g.set.bodyweight)} kg bw`}
                </Text>
                <View style={s.links}>
                  {g.set.videoUrl && (
                    <Text accessibilityRole="link" onPress={() => void Linking.openURL(g.set.videoUrl!)} style={[s.link, { color: colors.fg }]}>
                      ▶ Video
                    </Text>
                  )}
                  <Text accessibilityRole="button" onPress={() => onEdit(g.set)} style={[s.link, { color: colors.fg }]}>
                    Edit
                  </Text>
                </View>
              </View>
              <View style={s.side}>
                {g.hits.map((h) => (
                  <Badge key={h.kind}>{label(h)}</Badge>
                ))}
                <Text style={[s.sub, { color: colors.muted }]}>{when(g.set.at)}</Text>
              </View>
            </View>
          );
        })}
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
  lift: { fontFamily: fonts.bodyBold, fontSize: 15 },
  links: { flexDirection: "row", gap: 18 },
  link: { fontFamily: fonts.mono, fontSize: 12, letterSpacing: 0.6, textTransform: "uppercase", textDecorationLine: "underline", paddingVertical: 6 },
  side: { alignItems: "flex-end", gap: 4 },
});
