import type { User } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { BackHandler, View } from "react-native";
import { useProfile } from "./hooks/useProfile";
import { activeWorkout, useWorkouts } from "./lib/workouts";
import { History } from "./screens/History";
import { NewPlan } from "./screens/NewPlan";
import { PlanFlow, planRouteUp, type PlanRoute } from "./screens/PlanFlow";
import { Plans } from "./screens/Plans";
import { Profile } from "./screens/Profile";
import { Records } from "./screens/Records";
import { Today } from "./screens/Today";
import { WorkoutScreen } from "./screens/WorkoutScreen";
import { Header } from "./ui/Header";
import { TabBar, type Tab } from "./ui/TabBar";

type Page = "today" | "records" | "history" | "profile" | "workout" | "plans" | "newPlan" | "plan";

const TABS: Tab<Page>[] = [
  { key: "today", label: "Today" },
  { key: "records", label: "Records" },
  { key: "history", label: "History" },
];

/** The tab a page lives under; Profile and the plan screens have none. */
const tabFor = (p: Page): Page | null => (p === "profile" || p === "plans" || p === "newPlan" || p === "plan" ? null : p);

/**
 * Signed-in app: header, the current page, bottom nav. Android back returns to Today; inside
 * a plan it goes up one page at a time. The workout screen hides the nav to leave room for the keypad.
 */
export function AppShell({ user }: { user: User }) {
  const [page, setPage] = useState<Page>("today");
  const [focus, setFocus] = useState<string | null>(null);
  const [planRoute, setPlanRoute] = useState<PlanRoute | null>(null);
  const { profile, update, error } = useProfile(user.id);
  const workout = activeWorkout(useWorkouts());

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (page === "today") return false;
      const up = page === "plan" && planRoute ? planRouteUp(planRoute) : null;
      if (up) setPlanRoute(up);
      else setPage(page === "plan" || page === "newPlan" ? "plans" : "today");
      return true;
    });
    return () => sub.remove();
  }, [page, planRoute]);

  const meta = user.user_metadata as { full_name?: string; avatar_url?: string };
  const openPlan = (id: string) => {
    setPlanRoute({ planId: id });
    setPage("plan");
  };
  const openLift = (id: string) => {
    setFocus(id);
    setPage("records");
  };
  const training = page === "workout" && workout;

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
        {training ? (
          <WorkoutScreen workout={workout} bar={profile.bar_kg} plates={profile.plates} scale={profile.effort_scale} onDone={() => setPage("today")} />
        ) : page === "records" ? (
          <Records focus={focus} onFocus={setFocus} scale={profile.effort_scale} />
        ) : page === "history" ? (
          <History scale={profile.effort_scale} />
        ) : page === "plans" ? (
          <Plans onOpen={openPlan} onNew={() => setPage("newPlan")} />
        ) : page === "newPlan" ? (
          <NewPlan onCreated={openPlan} />
        ) : page === "plan" && planRoute ? (
          <PlanFlow route={planRoute} onRoute={setPlanRoute} onExit={() => setPage("plans")} />
        ) : page === "profile" ? (
          <Profile email={user.email} profile={profile} error={error} onUpdate={(p) => void update(p)} onPlans={() => setPage("plans")} />
        ) : (
          <Today onLift={openLift} onTrain={() => setPage("workout")} onPlans={() => setPage("plans")} />
        )}
      </View>
      {!training && <TabBar tabs={TABS} active={tabFor(page)} onChange={setPage} />}
    </View>
  );
}
