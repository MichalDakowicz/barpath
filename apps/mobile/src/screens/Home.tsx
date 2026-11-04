import type { User } from "@supabase/supabase-js";
import { StyleSheet, View } from "react-native";
import { Avatar } from "../ui/Avatar";
import { Logo } from "../ui/Logo";
import { Mega } from "../ui/Mega";
import { Screen } from "../ui/Screen";

export function Home({ user }: { user: User }) {
  const meta = user.user_metadata as { full_name?: string; avatar_url?: string };
  return (
    <Screen>
      <View style={s.header}>
        <Logo />
        <Avatar name={meta.full_name ?? user.email ?? null} photo={meta.avatar_url} />
      </View>
      <Mega lead="Time to" word="train." />
    </Screen>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
});
