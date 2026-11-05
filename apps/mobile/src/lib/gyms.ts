import { activateGym, GYM_COLUMNS, gymFromRow, gymToRow, newGym, type Gym, type GymRow, type GymTemplate } from "@barpath/core";
import { randomUUID } from "expo-crypto";
import { createDocStore } from "./docs";

// The signed-in user's gyms. Deactivations are pushed first, for the one-active-gym index.

const store = createDocStore<Gym, GymRow>({
  table: "gym",
  columns: GYM_COLUMNS,
  fromRow: gymFromRow,
  toRow: gymToRow,
  pushOrder: (a, b) => Number(a.active) - Number(b.active),
});

export const attachGyms = store.attach;
export const detachGyms = store.detach;
export const useGyms = store.use;
export const deleteGym = store.remove;

export function saveGym(gym: Gym) {
  store.save([{ ...gym, updatedAt: new Date().toISOString() }]);
}

/** A new gym from a template; the first one becomes the active gym. */
export function addGym(template: GymTemplate): Gym {
  const gym = { ...newGym(template, randomUUID(), new Date().toISOString()), active: store.get().length === 0 };
  store.save([gym]);
  return gym;
}

export function setActiveGym(id: string) {
  const gyms = store.get();
  const now = new Date().toISOString();
  store.save(
    activateGym(gyms, id)
      .filter((g, i) => g.active !== gyms[i]!.active)
      .map((g) => ({ ...g, updatedAt: now })),
  );
}
