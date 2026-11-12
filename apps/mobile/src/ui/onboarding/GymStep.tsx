import { GYM_TEMPLATES, type GymTemplate } from "@barpath/core";
import { useState } from "react";
import { View } from "react-native";
import type { OnboardingFlow } from "../../lib/useOnboarding";
import { Chip } from "../Chip";
import { Label } from "../Type";
import { controls, StepButtons } from "./Controls";
import { COACH_SAYS } from "./copy";
import { Say } from "./Say";

export function GymStep({ flow }: { flow: OnboardingFlow }) {
  const { existingGym } = flow;
  const [choice, setChoice] = useState<GymTemplate | "keep" | undefined>(existingGym ? "keep" : undefined);
  const hint = GYM_TEMPLATES.find((t) => t.id === choice)?.hint;

  return (
    <View style={controls.step}>
      <Say>{COACH_SAYS.gym}</Say>
      <View style={controls.chips}>
        {existingGym && <Chip label={`Keep ${existingGym.name}`} on={choice === "keep"} onPress={() => setChoice("keep")} />}
        {GYM_TEMPLATES.map((t) => (
          <Chip key={t.id} label={existingGym ? `New: ${t.label}` : t.label} on={choice === t.id} onPress={() => setChoice(t.id)} />
        ))}
      </View>
      {hint && <Label>{hint}</Label>}
      <StepButtons label="Continue" disabled={!choice} onNext={() => choice && flow.chooseGym(choice)} onSkip={flow.skip} />
    </View>
  );
}
