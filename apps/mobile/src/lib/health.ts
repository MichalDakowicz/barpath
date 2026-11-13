import { HEALTH_TYPES } from "@barpath/core";
import { Linking } from "react-native";
import { getSdkStatus, initialize, openHealthConnectSettings, requestPermission, SdkAvailabilityStatus } from "react-native-health-connect";
import { scheduleHealthTask } from "./healthBackground";
import { HC_TYPE } from "./healthRead";
import { bumpGeneration, setHealthState, UNLINKED } from "./healthState";
import { grantedHealth, resetHealth, syncHealth } from "./healthSync";
import { supabase } from "./supabase";

export { openHealthConnectSettings } from "react-native-health-connect";
export { resetHealth, syncHealth } from "./healthSync";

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
 * needs at least one type granted; a watch that exports only some of them is fine. The link is
 * tied to the signed-in account. Never throws.
 */
export async function connectHealth(): Promise<ConnectResult> {
  try {
    const availability = await healthAvailability();
    if (availability !== "available") return availability;
    const owner = (await supabase.auth.getSession()).data.session?.user.id;
    if (!owner) return "failed";
    await initialize();
    await requestPermission([...HEALTH_TYPES.map((t) => ({ accessType: "read" as const, recordType: HC_TYPE[t] })), { accessType: "read", recordType: "BackgroundAccessPermission" }]);
    const granted = await grantedHealth();
    if (!granted.types.length) return "denied";
    bumpGeneration();
    setHealthState({ ...UNLINKED, connected: true, owner, background: granted.background });
    await scheduleHealthTask(granted.background);
    void syncHealth("manual");
    return "connected";
  } catch {
    return "failed";
  }
}

/**
 * Stops reading and cancels the daily task. Only the phone's own link is dropped: Android applies a
 * permission revoke only after the app restarts, so the user manages permissions in Health
 * Connect itself (see openHealthConnectSettings). Rows already uploaded stay.
 */
export const disconnectHealth = resetHealth;
