import { StatusBar } from "expo-status-bar";
import { StyleSheet, Text, View, useColorScheme } from "react-native";

const colors = {
  light: { bg: "#faf7f0", fg: "#111111" },
  dark: { bg: "#111111", fg: "#f5f1e8" },
};

export function App() {
  const c = colors[useColorScheme() === "dark" ? "dark" : "light"];
  return (
    <View style={[styles.root, { backgroundColor: c.bg }]}>
      <Text style={[styles.title, { color: c.fg }]}>Barpath</Text>
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 40, fontWeight: "900" },
});
