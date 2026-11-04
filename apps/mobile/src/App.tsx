import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useSession } from "./hooks/useSession";
import { attachUser } from "./lib/sets";
import { Home } from "./screens/Home";
import { SignIn } from "./screens/SignIn";

// Keep the splash up until the stored session is read, so there is no sign-in flash.
void SplashScreen.preventAutoHideAsync();

export function App() {
  const session = useSession();

  const userId = session?.user.id;

  useEffect(() => {
    if (session !== undefined) void SplashScreen.hideAsync();
  }, [session]);

  useEffect(() => {
    if (userId) attachUser(userId);
  }, [userId]);

  if (session === undefined) return null;
  return <SafeAreaProvider>{session ? <Home user={session.user} /> : <SignIn />}</SafeAreaProvider>;
}
