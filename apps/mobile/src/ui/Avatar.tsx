import { brights, ink } from "@barpath/core";
import { Image, StyleSheet, Text, View } from "react-native";
import { fonts } from "../theme/fonts";
import { useTheme } from "../theme/useTheme";

/** Round profile picture: Google photo when there is one, else the first initial. */
export function Avatar({ name, photo, size = 40, active }: { name: string | null; photo?: string; size?: number; active?: boolean }) {
  const { colors } = useTheme();
  const box = { width: size, height: size, borderRadius: size / 2, borderColor: colors.edge };
  return (
    <View style={[s.ring, active && { borderColor: brights.orange }]}>
      <View style={[s.wrap, box]}>
        {photo ? (
          <Image source={{ uri: photo }} style={s.photo} />
        ) : (
          <Text style={[s.initial, { fontSize: size * 0.48 }]}>{(name ?? "?").slice(0, 1).toUpperCase()}</Text>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  // Active state mirrors the web's orange outline with a 2 px gap.
  ring: { borderWidth: 3, borderColor: "transparent", borderRadius: 999, padding: 2 },
  wrap: { borderWidth: 2, backgroundColor: brights.blue, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  photo: { width: "100%", height: "100%" },
  initial: { fontFamily: fonts.displayBlack, color: ink.onDeep },
});
