import { createCoachClient, type CoachBackend } from "@barpath/core";
import { supabase } from "./supabase";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

function backend(): CoachBackend | null {
  const db = supabase;
  if (!db || !url || !anonKey) return null;
  return {
    url,
    anonKey,
    accessToken: async () => (await db.auth.getSession()).data.session?.access_token ?? null,
    fetch: (input, init) => fetch(input, init),
    from: (table) => db.from(table),
  };
}

export const coach = createCoachClient(backend());
