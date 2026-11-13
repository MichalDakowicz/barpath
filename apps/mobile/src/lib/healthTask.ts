import { BackgroundTaskResult } from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import { HEALTH_TASK } from "./healthBackground";
import { syncHealth } from "./healthSync";

// Defined at module top level and imported from index.ts: the task can run with no UI mounted.
TaskManager.defineTask(HEALTH_TASK, async () => ((await syncHealth("background")) === "failed" ? BackgroundTaskResult.Failed : BackgroundTaskResult.Success));
