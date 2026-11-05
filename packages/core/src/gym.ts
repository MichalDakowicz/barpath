import { PLENTY, STANDARD_PLATES, type PlateStock } from "./plates";
import type { Profile } from "./profile";

// Gyms and what's in them. The active gym's bar and plates drive plate math and warm-ups;
// dumbbells and machine stacks round loads for those exercises; the equipment list tells the
// coach (later) what it can program.

export type GymTemplate = "commercial" | "home_barbell" | "dumbbells" | "calisthenics";

export const EQUIPMENT = ["rack", "bench", "pullup_bar", "dip_bars", "cables", "machines", "kettlebells", "bands", "rings"] as const;
export type Equipment = (typeof EQUIPMENT)[number];

export const EQUIPMENT_LABEL: Record<Equipment, string> = {
  rack: "Squat rack",
  bench: "Bench",
  pullup_bar: "Pull-up bar",
  dip_bars: "Dip bars",
  cables: "Cables",
  machines: "Machines",
  kettlebells: "Kettlebells",
  bands: "Bands",
  rings: "Rings",
};

export interface DumbbellRange {
  min: number;
  max: number;
  step: number;
}

export interface Gym {
  id: string;
  name: string;
  active: boolean;
  template: GymTemplate;
  /** Bar weights here, the usual one first. Empty: no barbell. */
  bars: number[];
  /** Plates with counts (both sides together). */
  plates: PlateStock[];
  dumbbells: DumbbellRange | null;
  /** Machine weight stack increment, kg. */
  stackStep: number | null;
  equipment: Equipment[];
  updatedAt: string;
}

export const GYM_TEMPLATES: { id: GymTemplate; label: string; hint: string }[] = [
  { id: "commercial", label: "Commercial gym", hint: "Barbells, plates, dumbbells, machines" },
  { id: "home_barbell", label: "Home barbell", hint: "Rack, bench, bar and a set of plates" },
  { id: "dumbbells", label: "Dumbbells only", hint: "Adjustable dumbbells and a bench" },
  { id: "calisthenics", label: "Calisthenics", hint: "Bars, rings and bands" },
];

const HOME_PLATES: PlateStock[] = [
  { kg: 20, count: 4 },
  { kg: 10, count: 4 },
  { kg: 5, count: 4 },
  { kg: 2.5, count: 4 },
  { kg: 1.25, count: 4 },
];

export function newGym(template: GymTemplate, id: string, now: string, name = GYM_TEMPLATES.find((t) => t.id === template)!.label): Gym {
  const base = { id, name, active: false, template, updatedAt: now };
  switch (template) {
    case "commercial":
      return { ...base, bars: [20, 15, 10], plates: STANDARD_PLATES, dumbbells: { min: 2.5, max: 50, step: 2.5 }, stackStep: 5, equipment: ["rack", "bench", "pullup_bar", "dip_bars", "cables", "machines", "kettlebells", "bands"] };
    case "home_barbell":
      return { ...base, bars: [20], plates: HOME_PLATES, dumbbells: null, stackStep: null, equipment: ["rack", "bench", "pullup_bar"] };
    case "dumbbells":
      return { ...base, bars: [], plates: [], dumbbells: { min: 2, max: 24, step: 2 }, stackStep: null, equipment: ["bench"] };
    case "calisthenics":
      return { ...base, bars: [], plates: [], dumbbells: null, stackStep: null, equipment: ["pullup_bar", "dip_bars", "rings", "bands"] };
  }
}

/** A gym built from the profile's bar and plates, for users who set those up before gyms. */
export const gymFromProfile = (p: Profile, id: string, now: string): Gym => ({
  ...newGym("commercial", id, now, "My gym"),
  active: true,
  bars: [p.bar_kg],
  plates: p.plates,
});

export const activeGym = (gyms: readonly Gym[]) => gyms.find((g) => g.active) ?? null;

/** Make one gym active; the others switch off. */
export const activateGym = (gyms: readonly Gym[], id: string): Gym[] => gyms.map((g) => ({ ...g, active: g.id === id }));

/** The profile as the rest of the app reads it: the active gym's bar and plates win. */
export function withGym(profile: Profile, gym: Gym | null): Profile {
  if (!gym) return profile;
  return { ...profile, bar_kg: gym.bars[0] ?? profile.bar_kg, plates: gym.plates };
}

/** Set how many of a plate size the gym has (both sides together); 0 removes the size. */
export function setPlateCount(plates: readonly PlateStock[], kg: number, count: number): PlateStock[] {
  const rest = plates.filter((p) => p.kg !== kg);
  return (count > 0 ? [...rest, { kg, count: Math.min(count, PLENTY) }] : rest).sort((a, b) => b.kg - a.kg);
}

/** Heaviest dumbbell at or below the weight, or the lightest one. */
export function dumbbellFor(weight: number, r: DumbbellRange): number {
  const steps = Math.floor((Math.min(weight, r.max) - r.min) / r.step + 1e-9);
  return Math.max(r.min, Math.round((r.min + Math.max(0, steps) * r.step) * 100) / 100);
}

/** Machine stack: nearest pin at or below the weight. */
export const stackFor = (weight: number, step: number) => Math.max(step, Math.floor(weight / step + 1e-9) * step);

export interface GymRow {
  id: string;
  name: string;
  active: boolean;
  template: GymTemplate;
  setup: { bars: number[]; plates: PlateStock[]; dumbbells: DumbbellRange | null; stackStep: number | null; equipment: Equipment[] };
  updated_at: string;
}

export const GYM_COLUMNS = "id, name, active, template, setup, updated_at";

export const gymFromRow = (r: GymRow): Gym => ({
  id: r.id,
  name: r.name,
  active: r.active,
  template: r.template,
  bars: (r.setup.bars ?? []).map(Number),
  plates: (r.setup.plates ?? []).map((p) => ({ kg: Number(p.kg), count: Number(p.count) })),
  dumbbells: r.setup.dumbbells ?? null,
  stackStep: r.setup.stackStep ?? null,
  equipment: r.setup.equipment ?? [],
  updatedAt: r.updated_at,
});

export const gymToRow = (g: Gym) => ({
  id: g.id,
  name: g.name,
  active: g.active,
  template: g.template,
  setup: { bars: g.bars, plates: g.plates, dumbbells: g.dumbbells, stackStep: g.stackStep, equipment: g.equipment },
  updated_at: g.updatedAt,
});
