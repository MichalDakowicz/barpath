import { BAR_WEIGHTS, brights, EFFORT_OPTIONS, GOAL_OPTIONS, ink, TONE_OPTIONS, type Option, type Profile as ProfileData } from "@barpath/core";
import { StyleSheet, TextInput, View } from "react-native";
import { signOut } from "../lib/auth";
import { useSyncStatus } from "../lib/sets";
import { useThemeSetting, type ThemeSetting } from "../lib/theme";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Eyebrow, Section } from "../ui/Bits";
import { Button } from "../ui/Button";
import { PlateEditor } from "../ui/PlateEditor";
import { Screen } from "../ui/Screen";
import { Segmented } from "../ui/Segmented";
import { Body, Label, Title } from "../ui/Type";

const THEMES: Option<ThemeSetting>[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const BARS: Option<string>[] = BAR_WEIGHTS.map((w) => ({ value: String(w), label: `${w} kg` }));

const SYNC_LABEL = { syncing: "Syncing…", synced: "Synced", offline: "Offline, will retry" } as const;

export function Profile(props: {
  email: string | undefined;
  profile: ProfileData;
  error: string | null;
  onUpdate: (patch: Partial<ProfileData>) => void;
  onPlans: () => void;
}) {
  const { email, profile, error, onUpdate, onPlans } = props;
  const { colors } = useTheme();
  const { theme, setTheme } = useThemeSetting();
  const sync = useSyncStatus();

  return (
    <Screen>
      <View style={s.head}>
        <Eyebrow items={["Profile", SYNC_LABEL[sync]]} />
        <Title>{profile.display_name ?? "Your profile"}</Title>
      </View>

      {error && <Body style={s.alert}>{error}</Body>}

      <Section title="Account">
        <View style={s.setting}>
          <Label>Name</Label>
          <TextInput
            key={profile.display_name ?? ""}
            defaultValue={profile.display_name ?? ""}
            maxLength={60}
            placeholder="Your name"
            placeholderTextColor={colors.muted}
            onEndEditing={(e) => {
              const v = e.nativeEvent.text.trim();
              if (v !== (profile.display_name ?? "")) onUpdate({ display_name: v || null });
            }}
            style={[s.input, { borderColor: colors.edge, color: colors.fg, backgroundColor: colors.surface }]}
          />
        </View>
        <View style={s.setting}>
          <Label>Signed in with Google</Label>
          <Body>{email ?? ""}</Body>
        </View>
        <Button label="Sign out" onPress={() => void signOut()} />
      </Section>

      <Section title="Training" hint="the coach plans around this">
        <Button label="Plans" onPress={onPlans} />
        <Segmented label="Goal" value={profile.goal} options={GOAL_OPTIONS} onChange={(goal) => onUpdate({ goal })} />
        <Segmented label="Barbell weight" value={String(profile.bar_kg)} options={BARS} onChange={(v) => onUpdate({ bar_kg: Number(v) })} />
        <Segmented label="Effort" value={profile.effort_scale} options={EFFORT_OPTIONS} onChange={(effort_scale) => onUpdate({ effort_scale })} />
      </Section>

      <Section title="Plates" hint="kg, both sides together">
        <PlateEditor plates={profile.plates} onChange={(plates) => onUpdate({ plates })} />
      </Section>

      <Section title="Coach" hint="how it talks, not what it decides">
        <Segmented label="Tone" value={profile.tone} options={TONE_OPTIONS} onChange={(tone) => onUpdate({ tone })} />
      </Section>

      <Section title="Appearance" hint="this phone">
        <Segmented label="Theme" value={theme} options={THEMES} onChange={setTheme} />
      </Section>
    </Screen>
  );
}

const s = StyleSheet.create({
  head: { gap: 8, paddingTop: 8 },
  alert: { backgroundColor: brights.yellow, color: ink.onBright, borderWidth: 2, borderColor: ink.outline, borderRadius: 12, padding: 12, fontSize: 15 },
  setting: { gap: 8 },
  input: { borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontFamily: fonts.bodySemi, fontSize: 16 },
});
