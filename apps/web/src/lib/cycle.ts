import { activeGym, plateRound, type PlanBlock, type Round } from "@barpath/core";
import { useGyms } from "./gyms";

const SHORT = { accumulation: "Acc", deload: "Deload", intensification: "Int", realization: "Real", test: "Test" } as const;

export interface WeekChip {
  /** 0-based week of the cycle. */
  week: number;
  label: string;
}

/** One chip per week of the cycle: "Acc 1" … "Acc 4", "Deload", "Int 1" …. */
export function weekChips(blocks: readonly PlanBlock[]): WeekChip[] {
  const out: WeekChip[] = [];
  for (const b of blocks) {
    for (let i = 0; i < b.weeks; i++) out.push({ week: out.length, label: b.weeks > 1 ? `${SHORT[b.kind]} ${i + 1}` : SHORT[b.kind] });
  }
  return out;
}

/** Loads snap to what the active gym's bar and plates can build. */
export function useRound(): Round {
  const gym = activeGym(useGyms());
  return plateRound(gym?.bars[0], gym?.plates.length ? gym.plates : undefined);
}
