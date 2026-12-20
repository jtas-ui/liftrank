import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { LineChart, shortDate } from '../Chart';
import { EXERCISES, getExercise } from '../exercises';
import { exerciseRecords } from '../gamify';
import { progressFor } from '../progression';
import type { BodyweightEntry, Unit, Workout } from '../types';
import { Body, Button, Card, Chip, colors, Heading, NumberField, Title } from '../ui';
import { formatWeight, fromUnit, toUnit } from '../units';

const BODYWEIGHT = 'bodyweight';

export function ProgressScreen({ workouts, unit, bodyweights, currentWeightKg, onLogWeight }: {
  workouts: Workout[];
  unit: Unit;
  bodyweights: BodyweightEntry[];
  currentWeightKg: number;
  onLogWeight: (weightKg: number) => void;
}) {
  const logged = useMemo(() => {
    const ids = new Set(workouts.flatMap((w) => w.exercises.map((e) => e.exerciseId)));
    return EXERCISES.filter((e) => ids.has(e.id));
  }, [workouts]);
  const [chosen, setChosen] = useState<string | null>(null);
  const selected = chosen === BODYWEIGHT ? BODYWEIGHT : (logged.find((e) => e.id === chosen) ?? logged[0])?.id ?? BODYWEIGHT;

  return (
    <>
      <Title>Progress</Title>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }}>
        <View style={styles.chips}>
          <Chip label="Body weight" selected={selected === BODYWEIGHT} onPress={() => setChosen(BODYWEIGHT)} />
          {logged.map((e) => (
            <Chip key={e.id} label={e.name} selected={e.id === selected} onPress={() => setChosen(e.id)} />
          ))}
        </View>
      </ScrollView>
      {selected === BODYWEIGHT ? (
        <BodyweightView entries={bodyweights} unit={unit} currentWeightKg={currentWeightKg} onLog={onLogWeight} />
      ) : (
        <ExerciseView key={selected} exerciseId={selected} workouts={workouts} unit={unit} />
      )}
      {!logged.length && <Body muted>Finish a workout and your weight and rep graphs show up here too.</Body>}
    </>
  );
}

function ExerciseView({ exerciseId, workouts, unit }: { exerciseId: string; workouts: Workout[]; unit: Unit }) {
  const points = useMemo(() => progressFor(workouts, exerciseId), [workouts, exerciseId]);
  const records = useMemo(() => exerciseRecords(workouts, exerciseId), [workouts, exerciseId]);
  if (!points.length) return null;
  const weighted = points.some((p) => p.topWeightKg > 0);
  return (
    <>
      {records && (
        <Card>
          <Heading>Personal records</Heading>
          {weighted && (
            <>
              <RecordRow label="Heaviest set" value={`${formatWeight(records.heaviestKg, unit)} × ${records.heaviestReps}`} />
              <RecordRow label="Best est. 1-rep max" value={formatWeight(records.bestE1rmKg, unit)} />
            </>
          )}
          <RecordRow label="Most reps in a set" value={`${records.mostReps}`} />
        </Card>
      )}
      {weighted && (
        <Card>
          <LineChart
            title="Heaviest set"
            unit={unit}
            color={colors.weightLine}
            points={points.map((p) => ({ date: p.date, value: toUnit(p.topWeightKg, unit) }))}
          />
        </Card>
      )}
      <Card>
        <LineChart
          title="Total reps"
          unit="reps"
          color={colors.repsLine}
          points={points.map((p) => ({ date: p.date, value: p.totalReps }))}
        />
      </Card>
      <Card>
        <Heading>{getExercise(exerciseId).name} log</Heading>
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

function RecordRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Body muted>{label}</Body>
      <Body>{value}</Body>
    </View>
  );
}

function BodyweightView({ entries, unit, currentWeightKg, onLog }: {
  entries: BodyweightEntry[];
  unit: Unit;
  currentWeightKg: number;
  onLog: (weightKg: number) => void;
}) {
  const [value, setValue] = useState<number | null>(Math.round(toUnit(currentWeightKg, unit) * 10) / 10);
  const [saved, setSaved] = useState(false);
  const valid = value !== null && fromUnit(value, unit) >= 35 && fromUnit(value, unit) <= 250;
  return (
    <>
      <Card>
        <Heading>Log today's weight</Heading>
        <View style={styles.logRow}>
          <NumberField
            label={`Body weight in ${unit}`}
            decimal
            value={value}
            onChange={(v) => {
              setValue(v);
              setSaved(false);
            }}
            style={{ width: 96, textAlign: 'center' }}
          />
          <Body muted>{unit}</Body>
          <View style={{ flex: 1 }}>
            <Button
              label={saved ? 'Saved' : 'Save'}
              disabled={!valid || saved}
              onPress={() => {
                if (value === null) return;
                onLog(fromUnit(value, unit));
                setSaved(true);
              }}
            />
          </View>
        </View>
        <Body muted>Your rank always uses your latest weight.</Body>
      </Card>
      {entries.length > 0 && (
        <Card>
          <LineChart
            title="Body weight"
            unit={unit}
            color={colors.weightLine}
            points={entries.map((e) => ({ date: e.date, value: toUnit(e.weightKg, unit) }))}
          />
        </Card>
      )}
      {entries.length > 0 && (
        <Card>
          <Heading>Weight log</Heading>
          {[...entries].reverse().map((e) => (
            <View key={e.date} style={styles.row}>
              <Body muted>{shortDate(e.date)}</Body>
              <Body>{formatWeight(e.weightKg, unit)}</Body>
            </View>
          ))}
        </Card>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', gap: 8 },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
