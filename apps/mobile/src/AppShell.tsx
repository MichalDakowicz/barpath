import type { User } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { BackHandler, View } from "react-native";
import { useProfile } from "./hooks/useProfile";
import { History } from "./screens/History";
import { Profile } from "./screens/Profile";
import { Records } from "./screens/Records";
import { Today } from "./screens/Today";
import { Workout } from "./screens/Workout";
import { Header } from "./ui/Header";
import { TabBar, type Tab } from "./ui/TabBar";

type Page = "today" | "records" | "history" | "profile" | "workout";

const TABS: Tab<Page>[] = [
  { key: "today", label: "Today" },
  { key: "records", label: "Records" },
  { key: "history", label: "History" },
];

/** Signed-in app: header, the current page, bottom nav. Android back returns to Today. */
export function AppShell({ user }: { user: User }) {
  const [page, setPage] = useState<Page>("today");
  const [focus, setFocus] = useState<string | null>(null);
  const [lift, setLift] = useState("squat");
  const { profile, update, error } = useProfile(user.id);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (page === "today") return false;
      setPage("today");
      return true;
    });
    return () => sub.remove();
  }, [page]);

  const meta = user.user_metadata as { full_name?: string; avatar_url?: string };
  const train = (id: string) => {
    setLift(id);
    setPage("workout");
  };
  const openLift = (id: string) => {
    setFocus(id);
    setPage("records");
  };

  return (
    <View style={{ flex: 1 }}>
      <Header
        name={profile.display_name ?? meta.full_name ?? user.email ?? null}
        photo={meta.avatar_url}
        onLogo={() => setPage("today")}
        onProfile={() => setPage("profile")}
        profileActive={page === "profile"}
      />
      <View style={{ flex: 1 }}>
        {page === "records" ? (
          <Records focus={focus} onFocus={setFocus} />
        ) : page === "history" ? (
          <History />
        ) : page === "workout" ? (
          <Workout exerciseId={lift} bar={profile.bar_kg} onExercise={setLift} />
        ) : page === "profile" ? (
          <Profile email={user.email} profile={profile} error={error} onUpdate={(p) => void update(p)} />
        ) : (
          <Today onLift={openLift} onTrain={train} />
        )}
      </View>
      <TabBar tabs={TABS} active={page === "profile" ? null : page === "workout" ? "today" : page} onChange={setPage} />
    </View>
  );
}
