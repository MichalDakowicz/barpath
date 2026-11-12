import { brights, stepProgress, type OnboardingStep } from "@barpath/core";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { fonts } from "../../theme/fonts";
import { useTheme } from "../../theme/useTheme";
import { Label } from "../Type";

/** Step counter with a bar, and the way out of the whole flow. */
export function Progress({ step, onSkipSetup }: { step: OnboardingStep; onSkipSetup: () => void }) {
  const { colors } = useTheme();
  const { index, total } = stepProgress(step);
  return (
    <View style={s.root}>
      <View style={s.row}>
        <Label>
          Step {index} of {total}
        </Label>
        <Pressable accessibilityRole="button" onPress={onSkipSetup} hitSlop={12}>
          <Text style={[s.skip, { color: colors.muted }]}>Skip setup</Text>
        </Pressable>
      </View>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel="Setup progress"
        accessibilityValue={{ min: 0, max: total, now: index }}
        style={[s.track, { backgroundColor: colors.line }]}
      >
        <View style={[s.fill, { width: `${(index / total) * 100}%` }]} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { gap: 8, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  skip: { fontFamily: fonts.bodySemi, fontSize: 15, textDecorationLine: "underline" },
  track: { height: 8, borderRadius: 4, overflow: "hidden" },
  fill: { height: 8, borderRadius: 4, backgroundColor: brights.orange },
});
