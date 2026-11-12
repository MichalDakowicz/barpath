import type { Profile } from "@barpath/core";
import { useEffect, useRef, useState } from "react";
import { loadOnboarding } from "./onboardingState";
import { usePlans } from "./plans";
import { useSets } from "./sets";
import { supabase } from "./supabase";

/** How long the app waits for the server before showing itself without knowing whether setup is due. */
const WAIT_MS = 1500;

/** Whether the account already has sets or plans on the server; null when it couldn't be asked. */
async function serverHasData(): Promise<boolean | null> {
  const count = { count: "exact", head: true } as const;
  const [sets, plans] = await Promise.all([supabase.from("workout_set").select("id", count), supabase.from("plan").select("id", count)]);
  if (sets.error || plans.error) return null;
  return (sets.count ?? 0) > 0 || (plans.count ?? 0) > 0;
}

/**
 * Whether the first-run setup is on screen. The first run is decided once, after the server has
 * confirmed the profile (the cached copy may lack `onboarded_at`) and has been asked whether the
 * account already holds data (the local stores are empty on a fresh install until they sync).
 * An account with data is stamped done. If the server can't be asked, setup waits for a later launch.
 * `pending` is true while that is undecided and the cached profile gives no answer, for at most WAIT_MS.
 */
export function useOnboardingGate(userId: string, profile: Profile, loaded: boolean, update: (patch: Partial<Profile>) => Promise<boolean>) {
  const sets = useSets();
  const plans = usePlans();
  const [first, setFirst] = useState<boolean | null>(null);
  const [again, setAgain] = useState(false);
  const [expired, setExpired] = useState(false);
  const stamp = useRef(update);
  stamp.current = update;
  const local = sets.length > 0 || plans.length > 0;
  const stamped = !!profile.onboarded_at;

  useEffect(() => {
    if (stamped) return;
    const t = setTimeout(() => setExpired(true), WAIT_MS);
    return () => clearTimeout(t);
  }, [stamped]);

  useEffect(() => {
    if (!loaded) return;
    if (stamped) return setFirst(false);
    // A run that was cut short has already saved sets; it resumes rather than counting as done.
    if (loadOnboarding(userId)) return setFirst(true);
    const done = () => void stamp.current({ onboarded_at: new Date().toISOString() });
    if (local) {
      done();
      return setFirst(false);
    }
    let live = true;
    void serverHasData().then((has) => {
      if (!live) return;
      if (has) done();
      setFirst(has === null ? false : !has);
    });
    return () => {
      live = false;
    };
    // Decided once per profile load: later local changes (the setup's own sets) must not reopen the question.
  }, [loaded, stamped, userId]);

  return {
    open: first === true || again,
    rerun: again,
    pending: first === null && !stamped && !expired,
    runAgain: () => setAgain(true),
    close: () => {
      setFirst(false);
      setAgain(false);
    },
  };
}
