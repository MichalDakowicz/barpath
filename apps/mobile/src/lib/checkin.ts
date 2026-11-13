import { CHECKIN_COLUMNS, checkinFromRow, checkinToRow, localDay, sorenessToLevel, todayCheckin, type Checkin, type CheckinRow, type Level, type Muscle } from "@barpath/core";
import { randomUUID } from "expo-crypto";
import { useEffect, useState } from "react";
import { readPref, writePref } from "./db";
import { createDocStore } from "./docs";
import { saveSoreness } from "./feedback";
import { supabase } from "./supabase";

// The morning check-in: one row per local day, saved on the phone first. Saving again the same day
// reuses the row's id, so the server's unique (owner, day) index holds.

const store = createDocStore<Checkin, CheckinRow>({
  table: "checkin",
  columns: CHECKIN_COLUMNS,
  fromRow: checkinFromRow,
  toRow: checkinToRow,
});

export const attachCheckin = store.attach;
export const detachCheckin = store.detach;
export const useCheckins = store.use;

export type CheckinAnswers = Pick<Checkin, "stress" | "fatigue" | "soreness" | "sleepH">;

/** Save today's answers. Muscles rated for the workout whose soreness was asked also go to its feedback rows, so the weekly set changes see them. */
export function saveCheckin(answers: CheckinAnswers, feedbackWorkoutId: string | null, now = new Date()) {
  const old = todayCheckin(store.get(), now);
  store.save([{ ...answers, id: old?.id ?? randomUUID(), day: localDay(now), updatedAt: now.toISOString() }]);
  if (!feedbackWorkoutId) return;
  const levels = Object.fromEntries(Object.entries(answers.soreness).map(([m, s]) => [m, sorenessToLevel(s)]));
  saveSoreness(feedbackWorkoutId, levels as Partial<Record<Muscle, Level>>);
}

const DISMISS_KEY = "checkin-dismissed";

/** The local day the lifter hid the card, on this phone. */
export const checkinDismissedDay = () => readPref(DISMISS_KEY);

/** Hide the card for the rest of today. */
export const dismissCheckin = (now = new Date()) => writePref(DISMISS_KEY, localDay(now));

/** Whether the "Slept ~h" stepper is worth showing: false only when the server already has a sleep reading for today from the watch. Offline or an error counts as "no reading", since the stepper is optional. */
export function useAsksSleep(): boolean | null {
  const [asks, setAsks] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.resolve(supabase.from("metric_sample").select("day, kind").eq("kind", "sleep_min").eq("day", localDay(new Date())).limit(1))
      .then(({ data, error }) => live && setAsks(!!error || !data?.length))
      .catch(() => live && setAsks(true));
    return () => {
      live = false;
    };
  }, []);
  return asks;
}
