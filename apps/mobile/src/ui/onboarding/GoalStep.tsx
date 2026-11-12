import { GOAL_OPTIONS, MAX_LIFTS, type Goal } from "@barpath/core";
import { useState } from "react";
import { View } from "react-native";
import type { OnboardingFlow } from "../../lib/useOnboarding";
import { Chip } from "../Chip";
import { Label } from "../Type";
import { controls, Group, StepButtons } from "./Controls";
import { COACH_SAYS } from "./copy";
import { Say } from "./Say";

export function GoalStep({ flow }: { flow: OnboardingFlow }) {
  const { answers } = flow.state;
  const [goal, setGoal] = useState<Goal | undefined>(answers.goal);
  const [priority, setPriority] = useState<string[]>(answers.priority ?? []);
  const hint = GOAL_OPTIONS.find((o) => o.value === goal)?.hint;
  const toggle = (id: string) => setPriority((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <View style={controls.step}>
      <Say>{COACH_SAYS.goal}</Say>
      <View style={controls.chips}>
        {GOAL_OPTIONS.map((o) => (
          <Chip key={o.value} label={o.label} on={goal === o.value} onPress={() => setGoal(o.value)} />
        ))}
      </View>
      {hint && <Label>{hint}</Label>}
      {goal === "strength" && (
        <Group label="Lifts that matter most (optional)">
          <View style={controls.chips}>
            {MAX_LIFTS.map((l) => (
              <Chip key={l.id} label={l.label} on={priority.includes(l.id)} onPress={() => toggle(l.id)} />
            ))}
          </View>
        </Group>
      )}
      <StepButtons label="Continue" disabled={!goal} onNext={() => flow.answer({ goal, priority: goal === "strength" ? priority : undefined })} onSkip={flow.skip} />
    </View>
  );
}
