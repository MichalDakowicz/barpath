import { PROFILE_COLUMNS, PROFILE_DEFAULTS, type Profile } from "@barpath/core";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

/** The signed-in user's profile row, with optimistic updates that roll back on failure. */
export function useProfile(userId: string) {
  const [profile, setProfile] = useState<Profile>(PROFILE_DEFAULTS);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void supabase
      .from("profile")
      .select(PROFILE_COLUMNS)
      .eq("id", userId)
      .single()
      .then(({ data, error: e }) => {
        if (!live) return;
        if (e) setError("Couldn't load your profile. Showing defaults.");
        else if (data) setProfile({ ...(data as Profile), bar_kg: Number(data.bar_kg) });
      });
    return () => {
      live = false;
    };
  }, [userId]);

  async function update(patch: Partial<Profile>) {
    const prev = profile;
    setProfile({ ...profile, ...patch });
    setError(null);
    const { error: e } = await supabase.from("profile").update(patch).eq("id", userId);
    if (e) {
      setProfile(prev);
      setError("Couldn't save that change. Try again.");
    }
  }

  return { profile, update, error };
}
