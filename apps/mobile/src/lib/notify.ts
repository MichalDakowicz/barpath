import * as Notifications from "expo-notifications";

// Notifications the app posts: the rest alarm and the gym-mode notice. While the app is open
// the rest alarm stays silent (the screen buzzes itself); the gym notice still sits in the shade.

export const GYM_NOTICE = "gym";

Notifications.setNotificationHandler({
  handleNotification: async (n) => ({
    shouldShowBanner: false,
    shouldShowList: n.request.identifier === GYM_NOTICE,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/** Ask for notifications if Android still can; true when they were just allowed. */
export async function askNotifications(): Promise<boolean> {
  const perm = await Notifications.getPermissionsAsync();
  if (perm.granted || !perm.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

export const canNotify = async () => (await Notifications.getPermissionsAsync()).granted;
