import { useEffect, useState } from "react";
import { AppState } from "react-native";

/** The next 04:00 (when the check-in opens) or midnight (when the day changes), whichever comes first. */
function nextBoundary(now: Date): number {
  const at = (h: number, day: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, h).getTime();
  return [at(4, 0), at(0, 1)].find((t) => t > now.getTime()) ?? at(4, 1);
}

/** The current moment, refreshed when the app comes back to the foreground and at the next 04:00 or midnight, so a screen left open notices a new day. */
export function useToday(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const t = new Date();
      setNow(t);
      clearTimeout(timer);
      timer = setTimeout(tick, nextBoundary(t) - t.getTime() + 1000);
    };
    tick();
    const sub = AppState.addEventListener("change", (s) => s === "active" && tick());
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, []);
  return now;
}
