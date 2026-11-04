import { SafeAreaProvider } from "react-native-safe-area-context";
import { Logo } from "./ui/Logo";
import { Mega } from "./ui/Mega";
import { Screen } from "./ui/Screen";

export function App() {
  return (
    <SafeAreaProvider>
      <Screen>
        <Logo />
        <Mega lead="Time to" word="train." />
      </Screen>
    </SafeAreaProvider>
  );
}
