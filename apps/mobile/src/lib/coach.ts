import { createCoachClient } from "@barpath/core";
import { fetch as streamingFetch } from "expo/fetch";
import { supabase } from "./supabase";

// expo's fetch can stream a response body, which the coach's replies need; React Native's cannot.
export const coach = createCoachClient({
  url: process.env.EXPO_PUBLIC_SUPABASE_URL!,
  anonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!,
  accessToken: async () => (await supabase.auth.getSession()).data.session?.access_token ?? null,
  fetch: streamingFetch as unknown as typeof fetch,
  from: (table) => supabase.from(table),
});
