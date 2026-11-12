import { addStrengthCycle, cyclePosition, removeCycle, restartCycle, setPlanBlockWeeks, type Plan } from "@barpath/core";
import { randomUUID } from "expo-crypto";
import { Alert } from "react-native";
import { savePlan } from "../lib/plans";
import { useWorkouts } from "../lib/workouts";
import { AddButton } from "./AddButton";
import { Section } from "./Bits";
import { Button } from "./Button";
import { CycleStrip } from "./CycleStrip";
import { Body } from "./Type";

/** A plan's strength cycle: add one, tune its blocks, start it over or take it off. */
export function CycleSection({ plan }: { plan: Plan }) {
  const at = cyclePosition(plan, useWorkouts());
  const blocks = plan.blocks ?? [];

  const confirm = (title: string, message: string, action: string, onYes: () => void) =>
    Alert.alert(title, message, [
      { text: "Cancel", style: "cancel" },
      { text: action, style: "destructive", onPress: onYes },
    ]);

  if (blocks.length === 0) {
    return (
      <Section title="Strength cycle">
        <Body>Run this plan in blocks: build up, deload, push heavier, then test. Each week's sets follow from your sessions.</Body>
        <AddButton label="Strength cycle" onPress={() => savePlan(addStrengthCycle(plan, randomUUID, new Date().toISOString()))} />
      </Section>
    );
  }

  return (
    <Section title="Strength cycle" hint={at && at.cycle > 1 ? `cycle ${at.cycle}` : undefined}>
      <CycleStrip blocks={blocks} at={at} onWeeks={(id, weeks) => savePlan(setPlanBlockWeeks(plan, id, weeks))} />
      <Button
        label="Start over"
        onPress={() => confirm("Start the cycle over?", "Your next workout is week 1 again. Logged workouts stay.", "Start over", () => savePlan(restartCycle(plan, new Date().toISOString())))}
      />
      <Button label="Remove cycle" onPress={() => confirm("Remove the cycle?", "The plan loops its sessions as written, with no blocks.", "Remove", () => savePlan(removeCycle(plan)))} />
    </Section>
  );
}
