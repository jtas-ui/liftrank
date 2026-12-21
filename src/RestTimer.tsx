import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { formatClock } from './rest';
import { settings } from './settings';
import { colors } from './ui';

export interface RestState {
  endsAt: number;
  alertId: string | null;
}

/** Bar above the tabs while resting. Calls onDone a few seconds after time is up. */
export function RestTimerBar({ rest, onAdd, onSkip, onDone }: {
  rest: RestState;
  onAdd: (seconds: number) => void;
  onSkip: () => void;
  onDone: () => void;
}) {
  const [now, setNow] = useState(Date.now());
  const left = (rest.endsAt - now) / 1000;
  const over = left <= 0;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!over) return;
    if (settings().restVibrate) Vibration.vibrate([0, 400, 200, 400]);
    const timer = setTimeout(onDone, 5000);
    return () => clearTimeout(timer);
  }, [over]);

  return (
    <View style={[styles.bar, over && { backgroundColor: colors.good }]} accessibilityLiveRegion="polite">
      <Text style={[styles.label, over && { color: colors.bg }]}>{over ? 'Rest over. Lift!' : `Rest ${formatClock(left)}`}</Text>
      {!over && (
        <>
          <Small label="+30s" onPress={() => onAdd(30)} />
          <Small label="Skip" onPress={onSkip} />
        </>
      )}
    </View>
  );
}

function Small({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.small}>
      <Text style={styles.smallText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 6,
    backgroundColor: colors.raised,
  },
  label: { flex: 1, color: colors.text, fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
  small: { minHeight: 44, minWidth: 64, borderRadius: 10, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  smallText: { color: colors.text, fontSize: 15, fontWeight: '700' },
});
