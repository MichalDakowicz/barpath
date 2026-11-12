import type { PlanBlock } from "@barpath/core";
import { ScrollView, StyleSheet } from "react-native";
import { cycleWeekChips } from "../lib/cycle";
import { Chip } from "./Chip";

/** Which week of the cycle to look at: the template, or one chip per week. Null is the template. */
export function WeekPicker({ blocks, value, onChange }: { blocks: readonly PlanBlock[]; value: number | null; onChange: (week: number | null) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row} accessibilityLabel="Cycle week">
      <Chip label="Template" on={value === null} onPress={() => onChange(null)} />
      {cycleWeekChips(blocks).map((c, i) => (
        <Chip key={i} label={c.label} on={value === i} onPress={() => onChange(i)} />
      ))}
    </ScrollView>
  );
}

const s = StyleSheet.create({ row: { gap: 8 } });
