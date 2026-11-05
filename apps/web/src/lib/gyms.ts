import { useSyncExternalStore } from "react";
import { activateGym, GYM_COLUMNS, gymFromRow, gymToRow, type Gym, type GymRow } from "@barpath/core";
import { supabase } from "./supabase";

// Gyms, kept like plans: edits show at once and are saved after a short pause. Local mode keeps
// them in localStorage.

const LOCAL_KEY = "barpath.gyms.local";
const SAVE_DELAY = 600;

let userId: string | null = null;
let gyms: Gym[] = readLocal();
let error: string | null = null;
const listeners = new Set<() => void>();
const pending = new Map<string, ReturnType<typeof setTimeout>>();

function readLocal(): Gym[] {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "[]") as Gym[];
  } catch {
    return [];
  }
}

const emit = () => listeners.forEach((l) => l());

function set(next: Gym[]) {
  gyms = next;
  if (!userId) {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
    } catch {
      // storage blocked: keep gyms for this tab
    }
  }
  emit();
}

function fail(message: string) {
  error = message;
  emit();
}

export async function attachGyms(id: string) {
  userId = id;
  gyms = [];
  error = null;
  emit();
  if (!supabase) return;
  const { data, error: e } = await supabase.from("gym").select(GYM_COLUMNS).order("created_at");
  if (userId !== id) return;
  if (e) return fail("Couldn't load your gyms. Check your connection and reload.");
  set((data as GymRow[]).map(gymFromRow));
}

export function detachGyms() {
  userId = null;
  set(readLocal());
}

async function upload(changed: Gym[]) {
  if (!supabase) return;
  // Deactivations first: one active gym per user is enforced by a unique index.
  for (const g of [...changed].sort((a, b) => Number(a.active) - Number(b.active))) {
    const { error: e } = await supabase.from("gym").upsert(gymToRow(g));
    if (e) return fail("Couldn't save your gym. Your last change may be lost if you reload.");
  }
  error = null;
  emit();
}

/** Show the edit now; save it once typing pauses. */
export function saveGym(gym: Gym) {
  const next = { ...gym, updatedAt: new Date().toISOString() };
  set(gyms.some((g) => g.id === gym.id) ? gyms.map((g) => (g.id === gym.id ? next : g)) : [...gyms, next]);
  if (!userId) return;
  clearTimeout(pending.get(gym.id));
  pending.set(
    gym.id,
    setTimeout(() => {
      pending.delete(gym.id);
      const latest = gyms.find((g) => g.id === gym.id);
      if (latest) void upload([latest]);
    }, SAVE_DELAY),
  );
}

export function setActiveGym(id: string) {
  const now = new Date().toISOString();
  const next = activateGym(gyms, id).map((g, i) => (g.active !== gyms[i]!.active ? { ...g, updatedAt: now } : g));
  const changed = next.filter((g, i) => g.active !== gyms[i]!.active);
  set(next);
  if (userId) void upload(changed);
}

export async function deleteGym(id: string) {
  clearTimeout(pending.get(id));
  pending.delete(id);
  set(gyms.filter((g) => g.id !== id));
  if (!userId || !supabase) return;
  const { error: e } = await supabase.from("gym").delete().eq("id", id);
  if (e) fail("Couldn't delete the gym on the server. Reload to see it again.");
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useGyms = () => useSyncExternalStore(subscribe, () => gyms);
export const getGyms = () => gyms;
export const useGymsError = () => useSyncExternalStore(subscribe, () => error);
