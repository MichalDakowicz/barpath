import { dayLabel, kg, topBarbell, type LoggedSet, type Profile } from "@barpath/core";
import { StyleSheet, Text, View } from "react-native";
import { setBlackPlates, useBlackPlates } from "../lib/plateStyle";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Barbell, perSideText } from "./Barbell";
import { Chip } from "./Chip";
import { H2 } from "./Type";

/** The lift's heaviest set, loaded on a bar with the plates entered for it (or worked out). */
export function TopBarbell({ sets, profile }: { sets: LoggedSet[]; profile: Profile }) {
  const { colors } = useTheme();
  const black = useBlackPlates();
  const view = topBarbell(sets, profile.bar_kg, profile.plates);
  if (!view) return null;
  const { set, perSide, exact } = view;
  const plates = `${exact ? "" : "≈ "}${perSideText(perSide)}`;
  return (
    <View style={s.wrap}>
      <Barbell perSide={perSide} label={`${kg(set.weight)} kg: ${plates}`} />
      <H2>
        {kg(set.weight)} kg × {set.reps}
      </H2>
      <Text style={[s.cap, { color: colors.muted }]}>
        Heaviest · {dayLabel(set.at.slice(0, 10))} · {plates}
        {!exact && " (closest your plates make)"}
      </Text>
      <Chip label="Black plates" on={black} onPress={() => setBlackPlates(!black)} />
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: "center", gap: 6 },
  cap: { fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.6, textTransform: "uppercase", textAlign: "center" },
});
