import { exerciseById, PREF_KINDS } from "@barpath/core";
import { StyleSheet, Text, View } from "react-native";
import { clearPref, setPref, usePrefs } from "../lib/prefs";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Section } from "./Bits";
import { Chip } from "./Chip";
import { LiftSearch } from "./LiftSearch";
import { Body } from "./Type";

/** Profile section: lifts you like, dislike or avoid. The coach will plan around these. */
export function ExercisePrefs() {
  const { colors } = useTheme();
  const prefs = usePrefs();
  const name = (id: string) => exerciseById(id)?.name ?? id;
  const sorted = [...prefs].sort((a, b) => name(a.id).localeCompare(name(b.id)));
  return (
    <Section title="Exercises" hint="like, dislike or avoid">
      <LiftSearch label="Add an exercise" onPick={(e) => setPref(e.id, prefs.find((p) => p.id === e.id)?.pref ?? "like")} />
      {sorted.length === 0 && <Body>Nothing yet. Liked lifts come first when you pick an exercise; avoided ones go last, marked ⚠.</Body>}
      {sorted.map((p) => (
        <View key={p.id} style={[s.row, { borderColor: colors.line }]}>
          <Text style={[s.name, { color: colors.fg }]}>{name(p.id)}</Text>
          <View style={s.chips}>
            {PREF_KINDS.map((k) => (
              <Chip key={k.id} label={`${k.mark} ${k.label}`} on={p.pref === k.id} onPress={() => setPref(p.id, k.id)} />
            ))}
            <Chip label="Remove" on={false} onPress={() => clearPref(p.id)} />
          </View>
        </View>
      ))}
    </Section>
  );
}

const s = StyleSheet.create({
  row: { gap: 8, paddingVertical: 10, borderBottomWidth: 1.5 },
  name: { fontFamily: fonts.bodyBold, fontSize: 16 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
});
