import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Button } from "../Button";
import { Label } from "../Type";

/** A step's buttons: the main one, and Skip. */
export function StepButtons({ label, disabled, onNext, onSkip, skipLabel = "Skip" }: { label: string; disabled?: boolean; onNext: () => void; onSkip: () => void; skipLabel?: string }) {
  return (
    <View style={s.row}>
      <Button variant="primary" label={label} disabled={disabled} onPress={onNext} />
      <Button label={skipLabel} onPress={onSkip} />
    </View>
  );
}

/** A labelled group of controls. */
export function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={s.group}>
      <Label>{label}</Label>
      {children}
    </View>
  );
}

export const controls = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  step: { gap: 14 },
});

const s = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  group: { gap: 8 },
});
