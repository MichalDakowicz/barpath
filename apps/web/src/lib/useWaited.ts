import { clock } from "@barpath/core";
import { useEffect, useState } from "react";

const QUIET_S = 8;

/** "0:24" since this came on the screen, so a long step shows that it moves. Null for the first seconds. */
export function useWaited(): string | null {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const from = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - from) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  return seconds < QUIET_S ? null : clock(seconds);
}
