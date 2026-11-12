import { useEffect, useState } from "react";
import { PROFILE_COLUMNS, PROFILE_DEFAULTS as DEFAULTS, profileFromRow, type Profile, type ProfileRow } from "@barpath/core";
import { supabase } from "./supabase";

const LOCAL_KEY = "barpath.profile";

function readLocal(): Profile {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "{}") as Partial<Profile>) };
  } catch {
    return DEFAULTS;
  }
}

/** Profile row for a signed-in user, or a browser-only copy in local mode. */
export function useProfile(userId: string | undefined) {
  const [profile, setProfile] = useState<Profile>(readLocal);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId || !supabase) {
      setProfile(readLocal());
      return;
    }
    let live = true;
    void supabase
      .from("profile")
      .select(PROFILE_COLUMNS)
      .eq("id", userId)
      .single()
      .then(({ data, error: e }) => {
        if (!live) return;
        if (e) setError("Couldn't load your profile. Showing defaults.");
        else if (data) setProfile(profileFromRow(data as ProfileRow));
      });
    return () => {
      live = false;
    };
  }, [userId]);

  async function update(patch: Partial<Profile>) {
    const prev = profile;
    const next = { ...profile, ...patch };
    setProfile(next);
    setError(null);
    if (!userId || !supabase) {
      try {
        localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
      } catch {
        // storage blocked: keep the change for this tab
      }
      return;
    }
    const { error: e } = await supabase.from("profile").update(patch).eq("id", userId);
    if (e) {
      setProfile(prev);
      setError("Couldn't save that change. Try again.");
    }
  }

  return { profile, update, error };
}
