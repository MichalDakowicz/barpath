import { kg, maxDayPlan, PR_GUIDE, PR_VERDICT_TITLE, prReadiness, type Accent, type Exercise, type LoggedSet, type PrVerdict, type Profile } from "@barpath/core";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { perSideText } from "./Barbell";
import { Badge, Section } from "./Bits";
import { Card, useCardInk } from "./Card";
import { Body, Label } from "./Type";

const num = (t: string) => (t.trim() === "" ? undefined : Number(t.replace(",", ".")));
const ACCENT: Record<PrVerdict, Accent> = { go: "green", careful: "yellow", wait: "red" };

/** "Should I try a PR today?": sleep check, max-day attempts for this lift, and when it makes sense. */
export function PrAttempt({ lift, sets, profile }: { lift: Exercise; sets: LoggedSet[]; profile: Profile }) {
  const { colors } = useTheme();
  const [sleep, setSleep] = useState({ hours: "", score: "" });
  const [guide, setGuide] = useState(false);
  const check = prReadiness({ sleepHours: num(sleep.hours), sleepScore: num(sleep.score), sets });
  const plan = maxDayPlan(sets, profile.bar_kg, profile.plates, lift.barbell);
  const input = [s.input, { borderColor: colors.edge, color: colors.fg, backgroundColor: colors.surface }];

  return (
    <Section title="Try a PR?" hint="sleep check + attempts">
      <View style={s.row}>
        <View style={s.field}>
          <Label>Slept, h</Label>
          <TextInput accessibilityLabel="Hours slept last night" style={input} keyboardType="decimal-pad" placeholder="7.5" maxLength={4} placeholderTextColor={colors.muted} value={sleep.hours} onChangeText={(hours) => setSleep({ ...sleep, hours })} />
        </View>
        <View style={s.field}>
          <Label>Sleep score</Label>
          <TextInput accessibilityLabel="Sleep score" style={input} keyboardType="number-pad" placeholder="0–100" placeholderTextColor={colors.muted} maxLength={3} value={sleep.score} onChangeText={(score) => setSleep({ ...sleep, score: score.replace(/[^0-9]/g, "") })} />
        </View>
      </View>

      <Card accent={ACCENT[check.verdict]} style={s.card}>
        <Verdict title={PR_VERDICT_TITLE[check.verdict]} reasons={check.reasons.map((r) => r.text)} />
      </Card>

      {plan && (
        <View>
          {plan.warmups.length > 0 && <Body>Warm-ups: {plan.warmups.map((w) => `${kg(w.weight)}×${w.reps}`).join(", ")}, then a single near the opener</Body>}
          {plan.attempts.map((a, i) => (
            <View key={a.name} style={[s.attempt, { borderColor: colors.line }]}>
              <Text style={[s.n, { color: colors.muted }]}>#{i + 1}</Text>
              <View style={s.main}>
                <Text style={[s.w, { color: colors.fg }]}>{kg(a.weight)} kg</Text>
                <Text style={[s.sub, { color: colors.muted }]}>
                  {a.name}
                  {a.plates.length ? ` · ${perSideText(a.plates)}` : ""}
                </Text>
              </View>
              {i === 2 && <Badge>PR</Badge>}
            </View>
          ))}
        </View>
      )}

      <Pressable accessibilityRole="button" accessibilityState={{ expanded: guide }} onPress={() => setGuide(!guide)}>
        <Text style={[s.guideHead, { color: colors.fg }]}>{guide ? "▾" : "▸"} When to try a PR</Text>
      </Pressable>
      {guide && PR_GUIDE.map((g) => <Body key={g}>• {g}</Body>)}
    </Section>
  );
}

function Verdict({ title, reasons }: { title: string; reasons: string[] }) {
  const ink = useCardInk();
  return (
    <>
      <Text style={[s.label, { color: ink ?? undefined }]}>Verdict</Text>
      <Text style={[s.title, { color: ink ?? undefined }]}>{title}</Text>
      {reasons.map((r) => (
        <Text key={r} style={[s.reason, { color: ink ?? undefined }]}>
          • {r}
        </Text>
      ))}
    </>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", gap: 10 },
  field: { flex: 1, gap: 6 },
  input: { minHeight: 48, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, fontFamily: fonts.display, fontSize: 22 },
  card: { gap: 6 },
  label: { fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.6, textTransform: "uppercase" },
  title: { fontFamily: fonts.displayBlack, fontSize: 28, lineHeight: 30, textTransform: "uppercase" },
  reason: { fontFamily: fonts.bodySemi, fontSize: 15 },
  attempt: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderBottomWidth: 1.5 },
  n: { fontFamily: fonts.mono, fontSize: 12, width: 30 },
  main: { flex: 1, gap: 2 },
  w: { fontFamily: fonts.displayBlack, fontSize: 24, lineHeight: 24 },
  sub: { fontFamily: fonts.body, fontSize: 13 },
  guideHead: { fontFamily: fonts.mono, fontSize: 13, letterSpacing: 0.6, textTransform: "uppercase", paddingVertical: 6 },
});
