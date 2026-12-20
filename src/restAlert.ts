import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

// Local notifications only: they need no push setup, which free sideloading could not sign anyway.
const supported = Platform.OS === 'ios' || Platform.OS === 'android';

if (supported) {
  // While the app is open the in-app timer already shows and vibrates, so stay quiet then.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: false,
      shouldShowList: false,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

let asked = false;

/** Schedules the "rest is over" alert for a locked phone. Returns its id, or null if it can't. */
export async function scheduleRestAlert(seconds: number): Promise<string | null> {
  if (!supported) return null;
  try {
    let { granted } = await Notifications.getPermissionsAsync();
    if (!granted && !asked) {
      asked = true;
      ({ granted } = await Notifications.requestPermissionsAsync());
    }
    if (!granted) return null;
    return await Notifications.scheduleNotificationAsync({
      content: { title: 'Rest is over', body: 'Time for your next set.', sound: 'default' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: Math.max(1, Math.round(seconds)) },
    });
  } catch {
    // The timer still works in the app without the alert.
    return null;
  }
}

export function cancelRestAlert(id: string | null): void {
  if (supported && id) Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
}
