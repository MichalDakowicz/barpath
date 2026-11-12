import { brights, PREF_KINDS, POPULAR_EXERCISES, type PrefKind } from "@barpath/core";
import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { usePrefs } from "../../lib/prefs";
import { fonts } from "../../theme/fonts";
import { useTheme } from "../../theme/useTheme";
import type { OnboardingFlow } from "../../lib/useOnboarding";
import { Chip } from "../Chip";
import { controls, Group, StepButtons } from "./Controls";
import { COACH_SAYS } from "./copy";
import { Say } from "./Say";

type Prefs = Record<string, PrefKind>;

/** none → like → dislike → avoid → none */
function cycle(prefs: Prefs, id: string): Prefs {
  const order = [undefined, ...PREF_KINDS.map((k) => k.id)];
  const next = order[(order.indexOf(prefs[id]) + 1) % order.length];
  const { [id]: _, ...rest } = prefs;
  return next ? { ...rest, [id]: next } : rest;
}

export function PrefsStep({ flow }: { flow: OnboardingFlow }) {
  const { colors } = useTheme();
  const saved = usePrefs();
  const [prefs, setPrefs] = useState<Prefs>(() => flow.state.answers.prefs ?? Object.fromEntries(saved.filter((p) => POPULAR_EXERCISES.some((e) => e.id === p.id)).map((p) => [p.id, p.pref])));
  const [injuries, setInjuries] = useState(flow.state.injuries?.text ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError(await flow.savePrefs(prefs, injuries));
    setBusy(false);
  }

  return (
    <View style={controls.step}>
      <Say>{COACH_SAYS.prefs}</Say>
      <View style={controls.chips}>
        {POPULAR_EXERCISES.map((e) => {
          const kind = PREF_KINDS.find((k) => k.id === prefs[e.id]);
          return (
            <Chip
              key={e.id}
              label={kind ? `${kind.mark} ${e.label}` : e.label}
              accessibilityLabel={`${e.label}: ${kind?.label.toLowerCase() ?? "no preference"}`}
              on={!!kind}
              onPress={() => setPrefs(cycle(prefs, e.id))}
            />
          );
        })}
      </View>
      <Group label="Injuries or limits (optional)">
        <TextInput
          accessibilityLabel="Injuries or limits"
          value={injuries}
          onChangeText={setInjuries}
          maxLength={500}
          multiline
          placeholder="e.g. sore left shoulder, no deep knee bend"
          placeholderTextColor={colors.muted}
          style={[s.input, { borderColor: colors.edge, color: colors.fg, backgroundColor: colors.surface }]}
        />
      </Group>
      {error && (
        <Text style={s.error} accessibilityRole="alert">
          {error}
        </Text>
      )}
      <StepButtons label="Continue" disabled={busy} onNext={() => void save()} onSkip={flow.skip} />
    </View>
  );
}

const s = StyleSheet.create({
  input: { minHeight: 72, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontFamily: fonts.body, fontSize: 16, textAlignVertical: "top" },
  error: { color: brights.red, fontFamily: fonts.bodySemi, fontSize: 15 },
});
