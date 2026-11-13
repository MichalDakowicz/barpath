import { Linking } from "react-native";
import { getSdkStatus, initialize, requestPermission, revokeAllPermissions, SdkAvailabilityStatus } from "react-native-health-connect";
import { scheduleHealthTask } from "./healthBackground";
import { READ_TYPES } from "./healthRead";
import { setHealthState } from "./healthState";
import { grantedHealth, syncHealth } from "./healthSync";

export { syncHealth } from "./healthSync";

export type HealthAvailability = "available" | "install" | "unavailable";
export type ConnectResult = "connected" | "denied" | HealthAvailability | "failed";

const PLAY_PACKAGE = "com.google.android.apps.healthdata";

/** Whether Health Connect can be used: ready, in need of an install or update, or not on this phone. */
export async function healthAvailability(): Promise<HealthAvailability> {
  try {
    const status = await getSdkStatus();
    if (status === SdkAvailabilityStatus.SDK_AVAILABLE) return "available";
    return status === SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED ? "install" : "unavailable";
  } catch {
    return "unavailable";
  }
}

/** Opens Health Connect's Play Store page. */
export function openHealthConnectStore() {
  void Linking.openURL(`market://details?id=${PLAY_PACKAGE}`).catch(() => Linking.openURL(`https://play.google.com/store/apps/details?id=${PLAY_PACKAGE}`).catch(() => undefined));
}

/**
 * Asks for read access to every type (plus background reads), then backfills 30 days. Connecting
 * needs at least one type granted; a watch that exports only some of them is fine. Never throws.
 */
export async function connectHealth(): Promise<ConnectResult> {
  try {
    const availability = await healthAvailability();
    if (availability !== "available") return availability;
    await initialize();
    await requestPermission([...READ_TYPES.map((recordType) => ({ accessType: "read" as const, recordType })), { accessType: "read", recordType: "BackgroundAccessPermission" }]);
    const granted = await grantedHealth();
    if (!granted.types.size) return "denied";
    setHealthState({ connected: true, background: granted.background, lastSync: null, sources: [] });
    await scheduleHealthTask(granted.background);
    void syncHealth("manual");
    return "connected";
  } catch {
    return "failed";
  }
}

/** Forgets the link and cancels the daily task. Also used on sign-out, so the next account starts with its own backfill. */
export async function resetHealth() {
  setHealthState({ connected: false, background: false, lastSync: null, sources: [] });
  await scheduleHealthTask(false);
}

/**
 * Stops reading and asks Health Connect to revoke the permissions. Android applies the revoke only
 * after the app restarts, so the phone's own flag is what stops reads right away. Rows already
 * uploaded stay.
 */
export async function disconnectHealth() {
  await resetHealth();
  await revokeAllPermissions().catch(() => undefined);
}
