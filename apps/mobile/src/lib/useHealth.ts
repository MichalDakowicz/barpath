import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { connectHealth, disconnectHealth, openHealthConnectSettings, openHealthConnectStore, syncHealth, type ConnectResult } from "./health";
import { useHealthState } from "./healthState";

const MESSAGES: Partial<Record<ConnectResult, string>> = {
  install: "Health Connect isn't installed on this phone yet.",
  unavailable: "Health Connect isn't available on this phone.",
  denied: "No access was granted. You can connect any time.",
  failed: "Couldn't reach Health Connect. Try again.",
};

/** Reads on app open (the once-an-hour throttle is in syncHealth) and again whenever the app returns to the foreground. */
export function useHealthOnOpen() {
  useEffect(() => {
    void syncHealth("open");
    const sub = AppState.addEventListener("change", (s) => s === "active" && void syncHealth("open"));
    return () => sub.remove();
  }, []);
}

/** The Health Connect link for a screen: its state and the actions behind Connect, Sync now and Disconnect. */
export function useHealth() {
  const state = useHealthState();
  const [result, setResult] = useState<ConnectResult | null>(null);
  const [connecting, setConnecting] = useState(false);

  /** Connect, or open the Play Store when the last try found Health Connect missing. */
  async function connect() {
    if (result === "install") {
      setResult(null);
      return openHealthConnectStore();
    }
    setConnecting(true);
    setResult(await connectHealth());
    setConnecting(false);
  }

  return {
    ...state,
    connecting,
    needsInstall: result === "install",
    denied: result === "denied",
    message: result ? (MESSAGES[result] ?? null) : null,
    connect,
    syncNow: () => void syncHealth("manual"),
    openSettings: () => openHealthConnectSettings(),
    disconnect: () => {
      setResult(null);
      void disconnectHealth();
    },
  };
}

export type HealthLink = ReturnType<typeof useHealth>;
