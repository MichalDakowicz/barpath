import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Null until the self-hosted instance is up and env vars are set; the app then runs local-only. */
export const supabase: SupabaseClient | null = url && anonKey ? createClient(url, anonKey) : null;

export function signInWithGoogle() {
  if (!supabase) return Promise.resolve();
  return supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: window.location.origin },
  });
}
