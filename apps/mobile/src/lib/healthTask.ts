import { BackgroundTaskResult } from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import { resetHealth, syncHealth } from "./health";
import { HEALTH_TASK } from "./healthBackground";
import { getHealthState } from "./healthState";
import { supabase } from "./supabase";

// Defined at module top level and imported from index.ts: the task can run with no UI mounted.
TaskManager.defineTask(HEALTH_TASK, async () => ((await syncHealth("background")) === "failed" ? BackgroundTaskResult.Failed : BackgroundTaskResult.Success));

// The link belongs to the account that made it: signing out or in as someone else drops it.
supabase.auth.onAuthStateChange((event, session) => {
  const { owner } = getHealthState();
  if (owner && (event === "SIGNED_OUT" || (session && session.user.id !== owner))) void resetHealth();
});
