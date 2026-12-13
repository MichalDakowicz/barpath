import { MUSCLE_LABEL, type Muscle, type Score } from "@barpath/core";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Button } from "./Button";
import { Card } from "./Card";
import { IconButton } from "./IconButton";
import { ScaleRow } from "./ScaleRow";
import { Body, H2 } from "./Type";

interface SorenessCardProps {
  muscles: readonly Muscle[];
  onSave: (soreness: Partial<Record<Muscle, Score>>) => void;
  onDismiss: () => void;
}

/** Soreness only, for a day the lifter trained before checking in: how yesterday's muscles feel. */
export function SorenessCard({ muscles, onSave, onDismiss }: SorenessCardProps) {
  const [scores, setScores] = useState<Partial<Record<Muscle, Score>>>({});
  return (
    <Card>
      <View style={s.head}>
        <H2 style={s.title}>Sore today?</H2>
        <IconButton icon="✕" label="Dismiss soreness question" onPress={onDismiss} />
      </View>
      <Body>How do these feel after yesterday's workout?</Body>
      {muscles.map((m) => (
        <ScaleRow key={m} label={`${MUSCLE_LABEL[m]} soreness`} ends={["none", "very"]} value={scores[m]} onChange={(v) => setScores((s) => ({ ...s, [m]: v }))} />
      ))}
      <View style={s.actions}>
        <Button variant="primary" label="Save" disabled={!muscles.some((m) => scores[m] !== undefined)} onPress={() => onSave(scores)} />
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  title: { flexShrink: 1 },
  actions: { flexDirection: "row", paddingTop: 4 },
});
