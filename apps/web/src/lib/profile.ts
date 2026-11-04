import { useEffect, useState } from "react";
import { supabase } from "./supabase";

export type Goal = "strength" | "hypertrophy" | "hybrid";
export type Tone = "buddy" | "professional";

export interface Profile {
  display_name: string | null;
  goal: Goal;
  tone: Tone;
  bar_kg: number;
}

const DEFAULTS: Profile = { display_name: null, goal: "hybrid", tone: "buddy", bar_kg: 20 };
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
      .select("display_name, goal, tone, bar_kg")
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
