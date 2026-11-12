import { EXPERIENCE_OPTIONS, MAX_AGE, MIN_AGE, SEX_OPTIONS, type Experience, type Sex } from "@barpath/core";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import type { OnboardingFlow } from "../../lib/useOnboarding";
import { Chip } from "../Chip";
import { NumField } from "../NumField";
import { controls, Group, StepButtons } from "./Controls";
import { COACH_SAYS } from "./copy";
import { Say } from "./Say";

export function AboutStep({ flow }: { flow: OnboardingFlow }) {
  const { answers } = flow.state;
  const [experience, setExperience] = useState<Experience | undefined>(answers.experience);
  const [bodyweight, setBodyweight] = useState(answers.bodyweight);
  const [height, setHeight] = useState(answers.height);
  const [age, setAge] = useState(answers.age);
  const [sex, setSex] = useState<Sex | undefined>(answers.sex);

  return (
    <View style={controls.step}>
      <Say>{COACH_SAYS.about}</Say>
      <Group label="Training experience">
        <View style={controls.chips}>
          {EXPERIENCE_OPTIONS.map((o) => (
            <Chip key={o.value} label={o.label} on={experience === o.value} onPress={() => setExperience(o.value)} />
          ))}
        </View>
      </Group>
      <View style={s.row}>
        <View style={s.cell}>
          <Group label="Weight, kg">
            <NumField label="Bodyweight, kg" value={bodyweight} optional min={20} max={400} onChange={setBodyweight} />
          </Group>
        </View>
        <View style={s.cell}>
          <Group label="Height, cm">
            <NumField label="Height, cm" value={height} optional integer min={100} max={250} onChange={setHeight} />
          </Group>
        </View>
        <View style={s.cell}>
          <Group label="Age">
            <NumField label="Age" value={age} optional integer min={MIN_AGE} max={MAX_AGE} onChange={setAge} />
          </Group>
        </View>
      </View>
      <Group label="Sex (optional)">
        <View style={controls.chips}>
          {SEX_OPTIONS.map((o) => (
            <Chip key={o.value} label={o.label} on={sex === o.value} onPress={() => setSex(sex === o.value ? undefined : o.value)} />
          ))}
        </View>
      </Group>
      <StepButtons label="Continue" onNext={() => flow.answer({ experience, bodyweight, height, age, sex })} onSkip={flow.skip} />
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", gap: 10 },
  cell: { flex: 1 },
});
