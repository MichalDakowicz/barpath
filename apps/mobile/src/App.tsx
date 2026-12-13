import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppShell } from "./AppShell";
import { useSession } from "./hooks/useSession";
import { loadLibrary, useLibraryVersion } from "./lib/exercises";
import { bundleStart } from "./lib/startup";
import { attachCheckin, detachCheckin } from "./lib/checkin";
import { attachFeedback, detachFeedback } from "./lib/feedback";
import { attachGyms, detachGyms } from "./lib/gyms";
import { attachPrefs, detachPrefs } from "./lib/prefs";
import { attachNotes, detachNotes } from "./lib/notes";
import { attachPlans, detachPlans } from "./lib/plans";
import { attachReadiness, detachReadiness } from "./lib/readinessData";
import { attachWorkouts, detachWorkouts } from "./lib/workouts";
import { attachUser, detachUser } from "./lib/sets";
import { applySavedTheme } from "./lib/theme";
import { SignIn } from "./screens/SignIn";
import { Frame } from "./ui/Screen";

// Keep the splash up until the stored session is read, so there is no sign-in flash.
void SplashScreen.preventAutoHideAsync();
applySavedTheme();

export function App() {
  const session = useSession();
  const userId = session?.user.id;
  useLibraryVersion();

  useEffect(() => {
    if (session === undefined) return;
    void SplashScreen.hideAsync();
    // Startup budget check (TASKS: cold start < 1.5 s). Native start before the bundle isn't in this
    // number; time the whole launch from `am start` to this line in logcat.
    console.info(`[barpath] first screen ${Date.now() - bundleStart} ms after the bundle started`);
  }, [session]);

  useEffect(() => {
    if (userId) {
      void loadLibrary();
      attachUser(userId);
      attachPlans(userId);
      attachWorkouts(userId);
      attachNotes(userId);
      attachGyms(userId);
      attachPrefs(userId);
      attachFeedback(userId);
      attachCheckin(userId);
      attachReadiness(userId);
    } else {
      detachUser();
      detachPlans();
      detachWorkouts();
      detachNotes();
      detachGyms();
      detachPrefs();
      detachFeedback();
      detachCheckin();
      detachReadiness();
    }
  }, [userId]);

  if (session === undefined) return null;
  return (
    <SafeAreaProvider>
      <Frame>{session ? <AppShell user={session.user} /> : <SignIn />}</Frame>
    </SafeAreaProvider>
  );
}
