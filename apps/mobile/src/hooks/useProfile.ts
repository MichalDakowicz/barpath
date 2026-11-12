import "expo-sqlite/localStorage/install";
import { PROFILE_COLUMNS, PROFILE_DEFAULTS, profileFromRow, type Profile, type ProfileRow } from "@barpath/core";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";

// The last profile seen is kept on the phone, so a workout started offline still uses the
// user's bar and plates rather than the defaults.

const key = (userId: string) => `barpath.profile.${userId}`;

function cached(userId: string): Profile {
  try {
    return { ...PROFILE_DEFAULTS, ...(JSON.parse(localStorage.getItem(key(userId)) ?? "{}") as Partial<Profile>) };
  } catch {
    return PROFILE_DEFAULTS;
  }
}

const remember = (userId: string, p: Profile) => localStorage.setItem(key(userId), JSON.stringify(p));

/**
 * The signed-in user's profile row, with optimistic updates that roll back on failure.
 * `loaded` turns true once the server has answered: only then is the row (onboarded_at) certain.
 */
export function useProfile(userId: string) {
  const [profile, setProfile] = useState<Profile>(() => cached(userId));
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  // Two updates in one tick (a step's answers, then the onboarding stamp) must build on each other.
  const latest = useRef(profile);

  useEffect(() => {
    let live = true;
    void supabase
      .from("profile")
      .select(PROFILE_COLUMNS)
      .eq("id", userId)
      .single()
      .then(({ data, error: e }) => {
        if (!live) return;
        if (e) return setError("Couldn't load your profile. Showing the last one saved on this phone.");
        if (!data) return;
        const p = profileFromRow(data as ProfileRow);
        latest.current = p;
        setProfile(p);
        setLoaded(true);
        remember(userId, p);
      });
    return () => {
      live = false;
    };
  }, [userId]);

  async function update(patch: Partial<Profile>) {
    const prev = latest.current;
    const next = { ...prev, ...patch };
    latest.current = next;
    setProfile(next);
    setError(null);
    const { error: e } = await supabase.from("profile").update(patch).eq("id", userId);
    if (e) {
      latest.current = prev;
      setProfile(prev);
      setError("Couldn't save that change. Try again.");
    } else remember(userId, next);
  }

  return { profile, update, error, loaded };
}
