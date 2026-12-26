import type { User } from "@supabase/supabase-js";
import { activeGym, withGym } from "@barpath/core";
import { useEffect, useState } from "react";
import { BackHandler, View } from "react-native";
import { useProfile } from "./hooks/useProfile";
import { useGyms } from "./lib/gyms";
import { useHealthOnOpen } from "./lib/useHealth";
import { useOnboardingGate } from "./lib/useOnboardingGate";
import { useKeyboardHeight } from "./lib/useKeyboardHeight";
import { endSessionChat } from "./lib/useCoachChat";
import { activeWorkout, useWorkouts } from "./lib/workouts";
import { Coach } from "./screens/Coach";
import { GymScreen } from "./screens/GymScreen";
import { Gyms } from "./screens/Gyms";
import { History } from "./screens/History";
import { NewPlan } from "./screens/NewPlan";
import { Onboarding } from "./screens/Onboarding";
import { PlanFlow, planRouteUp, type PlanRoute } from "./screens/PlanFlow";
import { Plans } from "./screens/Plans";
import { PostWorkout } from "./screens/PostWorkout";
import { PrFeed } from "./screens/PrFeed";
import { Profile } from "./screens/Profile";
import { Records } from "./screens/Records";
import { Today } from "./screens/Today";
import { WorkoutScreen } from "./screens/WorkoutScreen";
import { Header } from "./ui/Header";
import { TabBar, type Tab } from "./ui/TabBar";

type Page = "today" | "records" | "history" | "profile" | "workout" | "plans" | "newPlan" | "plan" | "gyms" | "gym" | "prFeed" | "coach" | "feedback";

const TABS: Tab<Page>[] = [
  { key: "today", label: "Today" },
  { key: "records", label: "Records" },
  { key: "history", label: "History" },
  { key: "plans", label: "Plans" },
  { key: "coach", label: "Coach" },
];

/** The tab a page lives under; Profile and the gym screens have none. */
const tabFor = (p: Page): Page | null =>
  p === "prFeed" ? "records" : p === "newPlan" || p === "plan" ? "plans" : ["profile", "gyms", "gym"].includes(p) ? null : p;

/**
 * Signed-in app: header, the current page, bottom nav. Android back returns to Today; inside
 * a plan it goes up one page at a time. The workout screen hides the nav to leave room for the keypad.
 */
export function AppShell({ user }: { user: User }) {
  const [page, setPage] = useState<Page>("today");
  const [focus, setFocus] = useState<string | null>(null);
  const [planRoute, setPlanRoute] = useState<PlanRoute | null>(null);
  const { profile, update, error, loaded } = useProfile(user.id);
  const setup = useOnboardingGate(user.id, profile, loaded, update);
  // What the screens read: the active gym's bar and plates over the profile's.
  const live = withGym(profile, activeGym(useGyms()));
  const [gymId, setGymId] = useState<string | null>(null);
  const [feedbackFor, setFeedbackFor] = useState<string | null>(null);
  const workout = activeWorkout(useWorkouts());

  useHealthOnOpen();

  // The coach chat lives as long as this signed-in session, not the Coach screen.
  useEffect(() => () => endSessionChat(user.id), [user.id]);

  useEffect(() => {
    if (setup.open) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (page === "today") return false;
      const up = page === "plan" && planRoute ? planRouteUp(planRoute) : null;
      if (up) setPlanRoute(up);
      else setPage(page === "plan" || page === "newPlan" ? "plans" : page === "gym" ? "gyms" : page === "gyms" ? "profile" : page === "prFeed" ? "records" : "today");
      return true;
    });
    return () => sub.remove();
  }, [page, planRoute, setup.open]);

  const meta = user.user_metadata as { full_name?: string; avatar_url?: string };
  const openPlan = (planId: string, sessionId?: string, week?: number) => {
    setPlanRoute({ planId, sessionId, week });
    setPage("plan");
  };
  const openLift = (id: string) => {
    setFocus(id);
    setPage("records");
  };
  const go = (p: Page) => !setup.open && setPage(p);
  const training = page === "workout" && workout;
  // The coach composer sits on the keyboard, so the nav steps aside while it is open.
  const keyboardOpen = useKeyboardHeight() > 0;
  const hideNav = setup.open || training || page === "feedback" || (page === "coach" && keyboardOpen);

  // Until the server says whether setup is due, show nothing rather than a flash of Today.
  if (setup.pending) return <View style={{ flex: 1 }} />;

  return (
    <View style={{ flex: 1 }}>
      <Header
        name={profile.display_name ?? meta.full_name ?? user.email ?? null}
        photo={meta.avatar_url}
        onLogo={() => go("today")}
        onProfile={() => go("profile")}
        profileActive={page === "profile"}
      />
      <View style={{ flex: 1 }}>
        {setup.open ? (
          <Onboarding
            userId={user.id}
            profile={profile}
            update={update}
            rerun={setup.rerun}
            onDone={(to) => {
              setup.close();
              setPage(to);
            }}
          />
        ) : training ? (
          <WorkoutScreen workout={workout} bar={live.bar_kg} plates={live.plates} scale={live.effort_scale} onDone={(finished) => {
              setFeedbackFor(finished);
              setPage(finished ? "feedback" : "today");
            }}
          />
        ) : page === "feedback" && feedbackFor ? (
          <PostWorkout workoutId={feedbackFor} onDone={() => setPage("today")} />
        ) : page === "records" ? (
          <Records
            focus={focus}
            onFocus={setFocus}
            onFeed={(id) => {
              setFocus(id);
              setPage("prFeed");
            }}
            profile={live}
          />
        ) : page === "prFeed" ? (
          <PrFeed exercise={focus} profile={live} />
        ) : page === "history" ? (
          <History scale={profile.effort_scale} />
        ) : page === "plans" ? (
          <Plans onOpen={openPlan} onNew={() => setPage("newPlan")} />
        ) : page === "newPlan" ? (
          <NewPlan onCreated={openPlan} />
        ) : page === "plan" && planRoute ? (
          <PlanFlow route={planRoute} onRoute={setPlanRoute} onExit={() => setPage("plans")} bar={live.bar_kg} plates={live.plates} />
        ) : page === "gyms" ? (
          <Gyms
            onOpen={(id) => {
              setGymId(id);
              setPage("gym");
            }}
          />
        ) : page === "gym" && gymId ? (
          <GymScreen id={gymId} onGone={() => setPage("gyms")} />
        ) : page === "coach" ? (
          <Coach userId={user.id} onLift={openLift} onSession={openPlan} />
        ) : page === "profile" ? (
          <Profile email={user.email} profile={profile} error={error} onUpdate={(p) => void update(p)} onPlans={() => setPage("plans")} onGyms={() => setPage("gyms")} onSetup={setup.runAgain} />
        ) : (
          <Today profile={profile} bar={live.bar_kg} plates={live.plates} onLift={openLift} onTrain={() => setPage("workout")} onPlans={() => setPage("plans")} onCoach={() => setPage("coach")} />
        )}
      </View>
      {!hideNav && <TabBar tabs={TABS} active={tabFor(page)} onChange={setPage} />}
    </View>
  );
}
