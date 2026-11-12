import { BLOCK_LABEL, plateRound, type CyclePosition, type PlanBlock, type PlateStock, type Round } from "@barpath/core";
import { useMemo } from "react";

/** The load rounding for the active gym's bar and plates, stable between renders. */
export const useRound = (bar: number, plates: readonly PlateStock[]): Round => useMemo(() => plateRound(bar, plates), [bar, plates]);

const SHORT: Record<PlanBlock["kind"], string> = { accumulation: "Acc", deload: "Deload", intensification: "Int", realization: "Real", test: "Test" };

/** "Intensification · week 2 of 3", with the cycle number once it has repeated. */
export function positionLabel(at: CyclePosition): string {
  const week = at.weeks > 1 ? ` · week ${at.week + 1} of ${at.weeks}` : "";
  return `${BLOCK_LABEL[at.block.kind]}${week}${at.cycle > 1 ? ` · cycle ${at.cycle}` : ""}`;
}

export interface CycleWeekChip {
  kind: PlanBlock["kind"];
  /** 0-based week within its block. */
  week: number;
  label: string;
}

/** One chip per week of the cycle: "Acc 1" … "Acc 4", "Deload", "Int 1" … */
export function cycleWeekChips(blocks: readonly PlanBlock[]): CycleWeekChip[] {
  return blocks.flatMap((b) =>
    Array.from({ length: b.weeks }, (_, week) => ({ kind: b.kind, week, label: b.weeks > 1 ? `${SHORT[b.kind]} ${week + 1}` : SHORT[b.kind] })),
  );
}
