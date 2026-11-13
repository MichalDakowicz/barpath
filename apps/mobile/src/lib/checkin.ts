import { CHECKIN_COLUMNS, checkinFromRow, checkinToRow, localDay, sorenessToLevel, todayCheckin, type Checkin, type CheckinRow, type Level, type Muscle, type SorenessWorkout } from "@barpath/core";
import { randomUUID } from "expo-crypto";
import { useEffect, useState } from "react";
import { readPref, writePref } from "./db";
import { createDocStore } from "./docs";
import { saveSoreness } from "./feedback";
import { useHealthState } from "./healthState";
import { supabase } from "./supabase";

// The morning check-in: one row per local day, saved on the phone first. Saving again the same day
// reuses the row's id; a row made on another device for the same day is replaced on push (owner, day).

const store = createDocStore<Checkin, CheckinRow>({
  table: "checkin",
  columns: CHECKIN_COLUMNS,
  fromRow: checkinFromRow,
  toRow: checkinToRow,
  onConflict: "owner,day",
  uniqueKey: (c) => c.day,
});

let owner: string | null = null;

export const attachCheckin = (userId: string) => {
  owner = userId;
  store.attach(userId);
};
export const detachCheckin = () => {
  owner = null;
  store.detach();
};
export const useCheckins = store.use;

export type CheckinAnswers = Pick<Checkin, "stress" | "fatigue" | "soreness" | "sleepH">;

/** Write 1 to 5 soreness scores onto the feedback rows of the given workouts' muscles; a muscle left unrated clears its answer. */
export function saveSorenessScores(soreness: Checkin["soreness"], targets: readonly SorenessWorkout[]) {
  for (const t of targets) {
    const levels: Partial<Record<Muscle, Level | null>> = {};
    for (const m of t.muscles) {
      const score = soreness[m];
      levels[m] = score === undefined ? null : sorenessToLevel(score);
    }
    saveSoreness(t.workout.id, levels);
  }
}

/** Save today's answers. Each workout in `targets` (yesterday's, with the muscles asked about) also gets its feedback rows updated, so the weekly set changes see them. */
export function saveCheckin(answers: CheckinAnswers, targets: readonly SorenessWorkout[], now = new Date()) {
  const old = todayCheckin(store.get(), now);
  store.save([{ ...answers, id: old?.id ?? randomUUID(), day: localDay(now), updatedAt: now.toISOString() }]);
  saveSorenessScores(answers.soreness, targets);
}

const dismissKey = () => `checkin-dismissed:${owner}`;

/** The local day the lifter hid the card, on this phone. */
export const checkinDismissedDay = () => (owner ? readPref(dismissKey()) : null);

/** Hide the card for the rest of today; returns that day. */
export function dismissCheckin(now = new Date()): string {
  const day = localDay(now);
  if (owner) writePref(dismissKey(), day);
  return day;
}

/** Whether the "Slept ~h" stepper is worth showing: false only when the server has a sleep reading for today from the watch. Offline or an error counts as "no reading", since the stepper is optional; a Health Connect read that lands later asks again. */
export function useAsksSleep(): boolean | null {
  const [asks, setAsks] = useState<boolean | null>(null);
  const { lastSync } = useHealthState();
  useEffect(() => {
    let live = true;
    void Promise.resolve(supabase.from("metric_sample").select("day, kind").eq("kind", "sleep_min").eq("day", localDay(new Date())).limit(1))
      .then(({ data, error }) => live && setAsks(!!error || !data?.length))
      .catch(() => live && setAsks(true));
    return () => {
      live = false;
    };
  }, [lastSync]);
  return asks;
}
