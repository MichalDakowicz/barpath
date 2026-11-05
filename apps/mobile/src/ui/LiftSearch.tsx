import { allExercises, byPref, PREF_KINDS, prefOf, searchExercises, type Exercise } from "@barpath/core";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useLibraryVersion } from "../lib/exercises";
import { usePrefs } from "../lib/prefs";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { LiftIcon } from "./LiftPicker";

/** Search the whole library by name; picking clears the box. */
export function LiftSearch({ onPick, label = "Find an exercise" }: { onPick: (e: Exercise) => void; label?: string }) {
  useLibraryVersion();
  const { colors } = useTheme();
  const [q, setQ] = useState("");
  const prefs = usePrefs();
  // Liked lifts first and avoided ones last among all matches, then by name match.
  const hits = byPref(searchExercises(q, Infinity), prefs).slice(0, 12);
  return (
    <View style={s.wrap}>
      <TextInput
        accessibilityLabel={label}
        value={q}
        onChangeText={setQ}
        placeholder={`${label} (${allExercises().length})`}
        placeholderTextColor={colors.muted}
        autoCorrect={false}
        style={[s.input, { borderColor: colors.edge, color: colors.fg, backgroundColor: colors.bg }]}
      />
      {q.trim() !== "" && (
        <View style={[s.hits, { borderColor: colors.edge, backgroundColor: colors.surface }]}>
          {hits.length === 0 && <Text style={[s.empty, { color: colors.muted }]}>No match.</Text>}
          {hits.map((e) => (
            <Pressable
              key={e.id}
              accessibilityRole="button"
              onPress={() => {
                onPick(e);
                setQ("");
              }}
              style={({ pressed }) => [s.hit, pressed && { backgroundColor: colors.line }]}
            >
              <LiftIcon id={e.id} ink={colors.fg} tile={colors.surface} size={24} />
              <Text style={[s.name, { color: colors.fg }]} numberOfLines={1}>
                {e.name}
              </Text>
              {prefOf(prefs, e.id) ? <Text style={[s.meta, { color: colors.fg }]}>{PREF_KINDS.find((k) => k.id === prefOf(prefs, e.id))?.mark}</Text> : null}
              {e.equipment ? <Text style={[s.meta, { color: colors.muted }]}>{e.equipment}</Text> : null}
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 6 },
  input: { minHeight: 48, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, fontFamily: fonts.body, fontSize: 16 },
  hits: { borderWidth: 1.5, borderRadius: 12, padding: 4 },
  hit: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingHorizontal: 10, borderRadius: 8 },
  name: { flex: 1, fontFamily: fonts.bodySemi, fontSize: 16 },
  meta: { fontFamily: fonts.body, fontSize: 13 },
  empty: { padding: 10, fontFamily: fonts.body, fontSize: 15 },
});
