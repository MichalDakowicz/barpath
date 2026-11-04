import { Pressable, StyleSheet, View } from "react-native";
import { Avatar } from "./Avatar";
import { Logo } from "./Logo";

/** Logo left, avatar right (opens Profile). No divider, like the web top bar. */
export function Header({ name, photo, onLogo, onProfile, profileActive }: {
  name: string | null;
  photo?: string;
  onLogo: () => void;
  onProfile: () => void;
  profileActive: boolean;
}) {
  return (
    <View style={s.bar}>
      <Pressable accessibilityRole="link" accessibilityLabel="Barpath home" onPress={onLogo} hitSlop={8}>
        <Logo />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Profile and settings"
        accessibilityState={{ selected: profileActive }}
        onPress={onProfile}
        hitSlop={8}
      >
        <Avatar name={name} photo={photo} active={profileActive} />
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 10 },
});
