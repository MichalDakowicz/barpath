import "expo-sqlite/localStorage/install";
import { adjustRest, exerciseById, restLeft, startRest, type RestTimer } from "@barpath/core";
import * as Notifications from "expo-notifications";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Alert, AppState, Vibration } from "react-native";

// The rest timer: an end time kept in storage plus one scheduled notification that goes off
// at that time. Nothing runs in the background; the screen only ticks while it's open.

const KEY = "barpath.rest";
const ASKED_EXACT = "barpath.rest.askedExact";
const CHANNEL = "rest";
const BUZZ = [0, 400, 200, 400];

interface Stored extends RestTimer {
  notificationId?: string;
}

let timer: Stored | null = load();
const listeners = new Set<() => void>();

function load(): Stored | null {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) ?? "null") as Stored | null;
    return t && t.endsAt > Date.now() ? t : null;
  } catch {
    return null;
  }
}

function set(next: Stored | null) {
  timer = next;
  if (next) localStorage.setItem(KEY, JSON.stringify(next));
  else localStorage.removeItem(KEY);
  listeners.forEach((l) => l());
}

// In the foreground the screen buzzes itself, so the notification stays silent there.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false }),
});

void Notifications.setNotificationChannelAsync(CHANNEL, {
  name: "Rest timer",
  importance: Notifications.AndroidImportance.HIGH,
  vibrationPattern: BUZZ,
  lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
});

/** Reschedule the running rest, e.g. once a permission is granted. */
const reschedule = () => timer && void replace(timer);

/**
 * Notification permission, then once a nudge to allow exact alarms so the rest ends on time.
 * True when notifications were just allowed.
 */
async function ensurePermissions(): Promise<boolean> {
  let perm = await Notifications.getPermissionsAsync();
  const newly = !perm.granted && perm.canAskAgain;
  if (newly) perm = await Notifications.requestPermissionsAsync();
  const exact = await Notifications.getExactAlarmPermissionsAsync();
  if (!exact.granted && exact.canAskAgain && !localStorage.getItem(ASKED_EXACT)) {
    localStorage.setItem(ASKED_EXACT, "1");
    Alert.alert("Rest timer on time", "Allow alarms so the rest timer goes off on time while your phone is locked.", [
      { text: "Not now", style: "cancel" },
      // An alarm scheduled before the grant is inexact; schedule it again.
      { text: "Allow", onPress: () => void Notifications.requestExactAlarmPermissionsAsync().then((r) => r.granted && reschedule()) },
    ]);
  }
  return newly && perm.granted;
}

async function schedule(t: RestTimer): Promise<string | undefined> {
  if (!(await Notifications.getPermissionsAsync()).granted) return undefined;
  return Notifications.scheduleNotificationAsync({
    content: { title: "Rest over", body: `Next set: ${exerciseById(t.exerciseId)?.name ?? t.exerciseId}`, vibrate: BUZZ },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: t.endsAt, channelId: CHANNEL },
  });
}

/** Replace the running timer (or none) and its notification. */
async function replace(next: RestTimer | null) {
  const old = timer?.notificationId;
  set(next);
  if (old) void Notifications.cancelScheduledNotificationAsync(old);
  if (!next) return;
  const notificationId = await schedule(next);
  // Another change may have landed while scheduling; only keep the id for the same timer.
  if (timer && timer.endsAt === next.endsAt && notificationId) set({ ...timer, notificationId });
  else if (notificationId) void Notifications.cancelScheduledNotificationAsync(notificationId);
}

export async function startRestTimer(exerciseId: string, seconds: number) {
  await replace(startRest(exerciseId, seconds, Date.now()));
  // The first rest asks for notifications, after its schedule was skipped for lack of them.
  if (await ensurePermissions()) reschedule();
}

export const adjustRestTimer = (seconds: number) => timer && void replace(adjustRest(timer, seconds, Date.now()));
export const stopRestTimer = () => timer && void replace(null);

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/**
 * The running timer and seconds left, ticking while the app is open. Buzzes when time is up,
 * then reports `done` for a moment so the screen can say so.
 */
export function useRestTimer(): { timer: RestTimer | null; left: number; done: boolean } {
  const t = useSyncExternalStore(subscribe, () => timer);
  const [now, setNow] = useState(Date.now);
  const [done, setDone] = useState(false);
  // `now` is from the last tick, which can predate a timer that just started.
  const left = t ? Math.min(t.total, restLeft(t, now)) : 0;

  useEffect(() => {
    if (!t) return;
    setDone(false);
    setNow(Date.now());
    const tick = setInterval(() => setNow(Date.now()), 250);
    // Back from the background after the rest ended: the notification already buzzed.
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") return;
      setNow(Date.now());
      if (restLeft(t, Date.now()) === 0) {
        void Notifications.dismissAllNotificationsAsync();
        set(null);
      }
    });
    return () => {
      clearInterval(tick);
      sub.remove();
    };
  }, [t]);

  useEffect(() => {
    if (!t || left > 0 || AppState.currentState !== "active") return;
    Vibration.vibrate(BUZZ);
    set(null);
    setDone(true);
  }, [t, left]);

  useEffect(() => {
    if (!done) return;
    const off = setTimeout(() => setDone(false), 3000);
    return () => clearTimeout(off);
  }, [done]);

  return { timer: t, left, done };
}
