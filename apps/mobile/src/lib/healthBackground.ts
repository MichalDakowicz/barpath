import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";

export const HEALTH_TASK = "barpath-health-sync";
const DAILY_MINUTES = 24 * 60;

/** Schedules or cancels the once-a-day background read (WorkManager). The system decides the exact time. */
export async function scheduleHealthTask(on: boolean) {
  try {
    const registered = await TaskManager.isTaskRegisteredAsync(HEALTH_TASK);
    if (on && !registered) await BackgroundTask.registerTaskAsync(HEALTH_TASK, { minimumInterval: DAILY_MINUTES });
    else if (!on && registered) await BackgroundTask.unregisterTaskAsync(HEALTH_TASK);
  } catch {
    // background work unavailable: the app still reads when it opens
  }
}
