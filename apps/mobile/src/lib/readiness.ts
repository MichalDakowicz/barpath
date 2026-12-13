import { localDay, readinessForDay, todayCheckin } from "@barpath/core";
import { useCheckins } from "./checkin";
import { useReadinessData } from "./readinessData";

/** Today's score from the phone's cached baseline, watch readings and local check-in. */
export function useReadiness(now = new Date()) {
  const { baselines, samples } = useReadinessData();
  const checkin = todayCheckin(useCheckins(), now);
  return readinessForDay(localDay(now), baselines, samples, checkin);
}
