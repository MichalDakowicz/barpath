import { SESSION_MINUTES, type SessionMinutes } from "@barpath/core";
import { useState } from "react";
import { View } from "react-native";
import type { OnboardingFlow } from "../../lib/useOnboarding";
import { Chip } from "../Chip";
import { controls, Group, StepButtons } from "./Controls";
import { COACH_SAYS } from "./copy";
import { Say } from "./Say";

const DAYS = [2, 3, 4, 5, 6];

export function TimeStep({ flow }: { flow: OnboardingFlow }) {
  const { answers } = flow.state;
  const [days, setDays] = useState(answers.days ?? 3);
  const [minutes, setMinutes] = useState<SessionMinutes>(answers.minutes ?? 60);

  return (
    <View style={controls.step}>
      <Say>{COACH_SAYS.time}</Say>
      <Group label="Days per week">
        <View style={controls.chips}>
          {DAYS.map((d) => (
            <Chip key={d} label={String(d)} on={days === d} onPress={() => setDays(d)} />
          ))}
        </View>
      </Group>
      <Group label="Session length">
        <View style={controls.chips}>
          {SESSION_MINUTES.map((m) => (
            <Chip key={m} label={`${m} min`} on={minutes === m} onPress={() => setMinutes(m)} />
          ))}
        </View>
      </Group>
      <StepButtons label="Continue" onNext={() => flow.answer({ days, minutes })} onSkip={flow.skip} />
    </View>
  );
}
