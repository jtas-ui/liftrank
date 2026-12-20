import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { LineChart, shortDate } from '../Chart';
import { EXERCISES, getExercise } from '../exercises';
import { progressFor } from '../progression';
import type { Unit, Workout } from '../types';
import { Body, Card, Chip, colors, Heading, Title } from '../ui';
import { formatWeight, toUnit } from '../units';

export function ProgressScreen({ workouts, unit }: { workouts: Workout[]; unit: Unit }) {
  const logged = useMemo(() => {
    const ids = new Set(workouts.flatMap((w) => w.exercises.map((e) => e.exerciseId)));
    return EXERCISES.filter((e) => ids.has(e.id));
  }, [workouts]);
  const [chosen, setChosen] = useState<string | null>(null);
  const selected = logged.find((e) => e.id === chosen) ?? logged[0];
  const points = useMemo(() => (selected ? progressFor(workouts, selected.id) : []), [workouts, selected]);

  if (!selected || !points.length) {
    return (
      <>
        <Title>Progress</Title>
        <Card>
          <Body>Finish a workout and your weight and rep graphs show up here.</Body>
        </Card>
      </>
    );
  }

  const weighted = points.some((p) => p.topWeightKg > 0);
  return (
    <>
      <Title>Progress</Title>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }}>
        <View style={styles.chips}>
          {logged.map((e) => (
            <Chip key={e.id} label={e.name} selected={e.id === selected.id} onPress={() => setChosen(e.id)} />
          ))}
        </View>
      </ScrollView>

      {/* The key resets the picked point when switching exercise. */}
      {weighted && (
        <Card>
          <LineChart
            key={`w-${selected.id}`}
            title="Heaviest set"
            unit={unit}
            color={colors.weightLine}
            points={points.map((p) => ({ date: p.date, value: toUnit(p.topWeightKg, unit) }))}
          />
        </Card>
      )}
      <Card>
        <LineChart
          key={`r-${selected.id}`}
          title="Total reps"
          unit="reps"
          color={colors.repsLine}
          points={points.map((p) => ({ date: p.date, value: p.totalReps }))}
        />
      </Card>

      <Card>
        <Heading>{getExercise(selected.id).name} log</Heading>
        {[...points].reverse().map((p) => (
          <View key={p.date} style={styles.row}>
            <Body muted>{shortDate(p.date)}</Body>
            <Body>
              {weighted ? `${formatWeight(p.topWeightKg, unit)}, ` : ''}
              {p.totalReps} reps
            </Body>
          </View>
        ))}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', gap: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
});
