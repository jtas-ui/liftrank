import { useState } from 'react';
import { StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import { colors } from './ui';
import { formatNumber } from './units';

export interface ChartPoint {
  date: string;
  value: number;
}

const HEIGHT = 190;
const PAD = { top: 14, right: 14, bottom: 26, left: 44 };

export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** Three to five round-numbered ticks covering the data. */
export function niceTicks(min: number, max: number): number[] {
  const span = max - min || Math.max(1, Math.abs(max) * 0.2);
  const rough = span / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? 10 * power);
  const first = Math.max(0, Math.floor(min / step) * step);
  const ticks = [first];
  while (ticks[ticks.length - 1] < max || ticks.length < 2) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

export function LineChart({ title, unit, color, points }: {
  title: string;
  unit: string;
  color: string;
  points: ChartPoint[];
}) {
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const index = picked !== null && picked < points.length ? picked : points.length - 1;
  const current = points[index];

  const values = points.map((p) => p.value);
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const low = ticks[0];
  const high = ticks[ticks.length - 1];
  const plotWidth = Math.max(1, width - PAD.left - PAD.right);
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;

  // Space points by real time so a two-week break looks like a break.
  const times = points.map((p) => new Date(p.date).getTime());
  const timeSpan = times[times.length - 1] - times[0];
  const x = (i: number) => PAD.left + (timeSpan ? (times[i] - times[0]) / timeSpan : 0.5) * plotWidth;
  const y = (v: number) => PAD.top + (1 - (v - low) / (high - low)) * plotHeight;
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');

  const pick = (event: GestureResponderEvent) => {
    const touchX = event.nativeEvent.locationX;
    let nearest = 0;
    points.forEach((_, i) => {
      if (Math.abs(x(i) - touchX) < Math.abs(x(nearest) - touchX)) nearest = i;
    });
    setPicked(nearest);
  };

  return (
    <View
      accessible
      accessibilityLabel={`${title}. ${points.length} workouts. ${shortDate(current.date)}: ${formatNumber(current.value)} ${unit}.`}
    >
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.date}>{shortDate(current.date)}</Text>
      </View>
      <Text style={styles.value}>
        {formatNumber(current.value)} <Text style={styles.unit}>{unit}</Text>
      </Text>
      <View
        style={{ height: HEIGHT }}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={pick}
        onResponderMove={pick}
      >
        {width > 0 && (
          <Svg width={width} height={HEIGHT} pointerEvents="none">
            {ticks.map((tick) => (
              <Line key={`g${tick}`} x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} stroke={colors.line} strokeWidth={1} />
            ))}
            {ticks.map((tick) => (
              <SvgText key={`t${tick}`} x={PAD.left - 8} y={y(tick) + 4} fill={colors.muted} fontSize={12} textAnchor="end">
                {formatNumber(tick)}
              </SvgText>
            ))}
            <Line x1={x(index)} x2={x(index)} y1={PAD.top} y2={PAD.top + plotHeight} stroke={colors.muted} strokeWidth={1} />
            <Path d={path} stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" fill="none" />
            <Circle cx={x(index)} cy={y(current.value)} r={6} fill={color} stroke={colors.card} strokeWidth={2} />
            <SvgText x={timeSpan ? PAD.left : width / 2} y={HEIGHT - 6} fill={colors.muted} fontSize={12} textAnchor={timeSpan ? 'start' : 'middle'}>
              {shortDate(points[0].date)}
            </SvgText>
            {timeSpan > 0 && (
              <SvgText x={width - PAD.right} y={HEIGHT - 6} fill={colors.muted} fontSize={12} textAnchor="end">
                {shortDate(points[points.length - 1].date)}
              </SvgText>
            )}
          </Svg>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  title: { color: colors.text, fontSize: 16, fontWeight: '700' },
  date: { color: colors.muted, fontSize: 14 },
  value: { color: colors.text, fontSize: 28, fontWeight: '800', marginTop: 4 },
  unit: { color: colors.muted, fontSize: 15, fontWeight: '600' },
});
