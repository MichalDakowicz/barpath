import { describeHealthSource, syncedAgo } from "@barpath/core";
import { StyleSheet, View } from "react-native";
import { useHealth } from "../lib/useHealth";
import { Section } from "./Bits";
import { Button } from "./Button";
import { Body, Label } from "./Type";

/** Profile → Health: the Health Connect link, what it last read and from which apps and devices. */
export function HealthSection() {
  const h = useHealth();

  return (
    <Section title="Health" hint="read only">
      {h.connected ? (
        <>
          <View style={s.lines}>
            <Label>{h.syncing ? "Syncing…" : h.lastFailed ? "Last sync failed" : h.lastSync ? `Last sync ${syncedAgo(h.lastSync, new Date())}` : "Not synced yet"}</Label>
            {!h.syncing && h.lastFailed && h.lastSync && <Label>{`Last good sync ${syncedAgo(h.lastSync, new Date())}`}</Label>}
            {h.sources.length > 0 && (
              <View style={s.lines}>
                <Label>Sources</Label>
                {h.sources.map((o) => (
                  <Body key={`${o.source}|${o.device}`}>{describeHealthSource(o)}</Body>
                ))}
              </View>
            )}
          </View>
          <Button label="Sync now" disabled={h.syncing} onPress={h.syncNow} />
          <Button label="Manage in Health Connect" onPress={h.openSettings} />
          <Button label="Disconnect" onPress={h.disconnect} />
        </>
      ) : (
        <>
          <Body>Connect a watch through Health Connect to see readiness.</Body>
          {h.message && <Body>{h.message}</Body>}
          <Button label={h.needsInstall ? "Install Health Connect" : "Connect Health Connect"} disabled={h.connecting} onPress={() => void h.connect()} />
          {h.denied && <Button label="Open Health Connect settings" onPress={h.openSettings} />}
        </>
      )}
    </Section>
  );
}

const s = StyleSheet.create({
  lines: { gap: 6 },
});
