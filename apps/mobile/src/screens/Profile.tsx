import { brights, EFFORT_OPTIONS, GOAL_OPTIONS, ink, TONE_OPTIONS, type Option, type Profile as ProfileData } from "@barpath/core";
import { Alert, StyleSheet, TextInput, View } from "react-native";
import { deleteAccount, signOut } from "../lib/auth";
import { useSyncStatus } from "../lib/sets";
import { useThemeSetting, type ThemeSetting } from "../lib/theme";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";
import { Eyebrow, Section } from "../ui/Bits";
import { Button } from "../ui/Button";
import { CoachNotes } from "../ui/CoachNotes";
import { ExercisePrefs } from "../ui/ExercisePrefs";
import { HealthSection } from "../ui/HealthSection";
import { LlmKeys } from "../ui/LlmKeys";
import { Screen } from "../ui/Screen";
import { Segmented } from "../ui/Segmented";
import { Body, Label, Title } from "../ui/Type";

const THEMES: Option<ThemeSetting>[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];


const SYNC_LABEL = { syncing: "Syncing…", synced: "Synced", offline: "Offline, will retry" } as const;

/** Two steps: a reminder to export on the web first, then the final yes. */
function confirmDelete() {
  Alert.alert("Delete your account?", "Every set, plan, workout, gym and setting is deleted for good. Export your data on the web first (Profile → Your data) if you want a copy.", [
    { text: "Cancel", style: "cancel" },
    {
      text: "Continue",
      style: "destructive",
      onPress: () =>
        Alert.alert("This can't be undone", "Delete the account now?", [
          { text: "Keep it", style: "cancel" },
          { text: "Delete everything", style: "destructive", onPress: () => void deleteAccount().then((e) => e && Alert.alert("Not deleted", e)) },
        ]),
    },
  ]);
}

export function Profile(props: {
  email: string | undefined;
  profile: ProfileData;
  error: string | null;
  onUpdate: (patch: Partial<ProfileData>) => void;
  onPlans: () => void;
  onGyms: () => void;
  onSetup: () => void;
}) {
  const { email, profile, error, onUpdate, onPlans, onGyms, onSetup } = props;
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
        <Button label="Delete account" onPress={confirmDelete} />
      </Section>

      <Section title="Training" hint="the coach plans around this">
        <Button label="Plans" onPress={onPlans} />
        <Button label="Run setup again" onPress={onSetup} />
        <Segmented label="Goal" value={profile.goal} options={GOAL_OPTIONS} onChange={(goal) => onUpdate({ goal })} />
        <Segmented label="Effort" value={profile.effort_scale} options={EFFORT_OPTIONS} onChange={(effort_scale) => onUpdate({ effort_scale })} />
      </Section>

      <Section title="Gyms" hint="bar, plates, dumbbells, equipment">
        <Button label="Gyms" onPress={onGyms} />
      </Section>

      <ExercisePrefs />

      <Section title="Coach" hint="how it talks, not what it decides">
        <Segmented label="Tone" value={profile.tone} options={TONE_OPTIONS} onChange={(tone) => onUpdate({ tone })} />
        <LlmKeys />
        <CoachNotes />
      </Section>

      <HealthSection />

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
