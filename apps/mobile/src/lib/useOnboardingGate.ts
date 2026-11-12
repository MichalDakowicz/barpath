import type { Profile } from "@barpath/core";
import { useEffect, useState } from "react";
import { loadOnboarding } from "./onboardingState";
import { usePlans } from "./plans";
import { useSets } from "./sets";

/**
 * Whether the first-run setup is on screen. The first run is decided once, after the server has
 * confirmed the profile (the cached copy has no `onboarded_at`), so it never flashes for an
 * existing account. An account that already has sets or plans is stamped done instead.
 */
export function useOnboardingGate(userId: string, profile: Profile, loaded: boolean, update: (patch: Partial<Profile>) => Promise<void>) {
  const sets = useSets();
  const plans = usePlans();
  const [first, setFirst] = useState<boolean | null>(null);
  const [again, setAgain] = useState(false);

  useEffect(() => {
    if (!loaded || first !== null) return;
    if (profile.onboarded_at) return setFirst(false);
    // A run that was cut short has already saved sets; it resumes rather than counting as done.
    if (loadOnboarding(userId)) return setFirst(true);
    if (sets.length || plans.length) {
      void update({ onboarded_at: new Date().toISOString() });
      return setFirst(false);
    }
    setFirst(true);
  }, [loaded, first, profile.onboarded_at, userId, sets.length, plans.length, update]);

  return {
    open: first === true || again,
    rerun: again,
    runAgain: () => setAgain(true),
    close: () => {
      setFirst(false);
      setAgain(false);
    },
  };
}
