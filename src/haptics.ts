import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

import { settings } from './settings';

const enabled = () => (Platform.OS === 'ios' || Platform.OS === 'android') && settings().haptics;

/** A light tap, for ticking off a set. */
export function tap(): void {
  if (enabled()) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

/** For records, rank-ups and level-ups. */
export function celebrate(): void {
  if (enabled()) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}
