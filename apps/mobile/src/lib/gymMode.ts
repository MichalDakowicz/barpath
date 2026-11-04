import "expo-sqlite/localStorage/install";
import * as Notifications from "expo-notifications";
import { useSyncExternalStore } from "react";
import { askNotifications, canNotify, GYM_NOTICE } from "./notify";

// Gym mode: one big set at a time, the screen kept on, and an ongoing notification with the
// current set. The choice is remembered, so reopening the app mid-workout lands back in it.

const KEY = "barpath.gymMode";
const CHANNEL = "gym";

let on = localStorage.getItem(KEY) === "1";
const listeners = new Set<() => void>();

void Notifications.setNotificationChannelAsync(CHANNEL, {
  name: "Gym mode",
  description: "The current set while you train",
  importance: Notifications.AndroidImportance.LOW,
});

// A notice left over from before the app was closed; gym mode posts a fresh one when it opens.
void Notifications.dismissNotificationAsync(GYM_NOTICE);

export function setGymMode(next: boolean) {
  on = next;
  if (next) localStorage.setItem(KEY, "1");
  else localStorage.removeItem(KEY);
  listeners.forEach((l) => l());
  if (next) void askNotifications();
}

export const useGymMode = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => on,
  );

// Posting is async; a post that lands after a clear takes itself down, and an older post
// never overwrites a newer one.
let wanted = false;
let generation = 0;

/** Post or update the ongoing notice. */
export async function showGymNotice(title: string, body: string) {
  wanted = true;
  const mine = ++generation;
  if (!(await canNotify()) || mine !== generation) return;
  await Notifications.scheduleNotificationAsync({
    identifier: GYM_NOTICE,
    content: { title, body, sticky: true, autoDismiss: false },
    trigger: { channelId: CHANNEL },
  });
  if (!wanted) void Notifications.dismissNotificationAsync(GYM_NOTICE);
}

export function clearGymNotice() {
  wanted = false;
  generation++;
  void Notifications.dismissNotificationAsync(GYM_NOTICE);
}
