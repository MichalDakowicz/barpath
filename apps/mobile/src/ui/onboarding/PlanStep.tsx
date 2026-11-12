import { brights, exerciseById, setsSummary, WEEKDAYS } from "@barpath/core";
import { StyleSheet, Text, View } from "react-native";
import { usePlans } from "../../lib/plans";
import { fonts } from "../../theme/fonts";
import { useTheme } from "../../theme/useTheme";
import type { OnboardingFlow } from "../../lib/useOnboarding";
import { Button } from "../Button";
import { Card } from "../Card";
import { Mega } from "../Mega";
import { Body, Label } from "../Type";
import { controls } from "./Controls";
import { COACH_SAYS } from "./copy";
import { Say } from "./Say";

export function PlanStep({ flow }: { flow: OnboardingFlow }) {
  const { colors } = useTheme();
  const hasPlan = usePlans().some((p) => p.active);
  const plan = flow.generated;
  if (!plan) return null;

  if ("error" in plan) {
    return (
      <View style={controls.step}>
        <Say>I couldn't build a plan from those answers.</Say>
        <Text style={s.error} accessibilityRole="alert">
          {plan.error}
        </Text>
        <Button variant="primary" label="Finish without a plan" onPress={flow.skipSetup} />
      </View>
    );
  }

  return (
    <View style={controls.step}>
      <Say>{COACH_SAYS.plan}</Say>
      <Card style={s.card}>
        <Label>First plan</Label>
        <Text style={[s.name, { color: colors.fg }]}>{plan.name}</Text>
        <Body>Train {plan.trainingDays.map((d) => WEEKDAYS[d - 1]).join(", ")}</Body>
        {plan.sessions.map((session) => (
          <View key={session.id} style={s.session}>
            <Text style={[s.sessionName, { color: colors.fg }]}>{session.name}</Text>
            <Body style={s.lines}>{session.exercises.map((e) => `${exerciseById(e.exerciseId)?.name ?? e.exerciseId} ${setsSummary(e.sets)}`).join("\n")}</Body>
          </View>
        ))}
        {plan.notes.map((n) => (
          <Label key={n}>{n}</Label>
        ))}
      </Card>
      <Mega lead="Time to" word="train." accent="green" size={44} />
      <View style={s.buttons}>
        <Button variant="primary" big label="Use this plan" onPress={() => flow.acceptPlan("today")} />
        {hasPlan && <Button label="Keep my current plan" onPress={flow.skipSetup} />}
        {flow.hasKey && <Button label="Change something" onPress={() => flow.acceptPlan("coach")} />}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { gap: 10 },
  name: { fontFamily: fonts.display, fontSize: 28, textTransform: "uppercase" },
  session: { gap: 2 },
  sessionName: { fontFamily: fonts.bodyBold, fontSize: 16 },
  lines: { fontSize: 15, lineHeight: 21 },
  buttons: { gap: 12 },
  error: { color: brights.red, fontFamily: fonts.bodySemi, fontSize: 15 },
});
