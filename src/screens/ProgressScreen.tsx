import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';
import { LineChart, shortDate } from '../Chart';
import { allExercises, type Exercise, getExercise, GROUPS } from '../exercises';
import { exerciseRecords, muscleBalance, recordsByWorkout, recordText, weekStart } from '../gamify';
import { progressFor } from '../progression';
import { bestOneRepMax, RANKED_LIFTS } from '../ranks';
import type { BodyweightEntry, Unit, Workout } from '../types';
import { Body, Button, Card, Chip, colors, Heading, NumberField, Title } from '../ui';
import { formatWeight, fromUnit, toUnit } from '../units';

const SECTIONS = [
  { id: 'lifts', label: 'Lifts' },
  { id: 'body', label: 'Body' },
  { id: 'week', label: 'This week' },
] as const;
type Section = (typeof SECTIONS)[number]['id'];

export function ProgressScreen({ workouts, unit, bodyweights, currentWeightKg, onLogWeight }: {
  workouts: Workout[];
  unit: Unit;
  bodyweights: BodyweightEntry[];
  currentWeightKg: number;
  onLogWeight: (weightKg: number) => void;
}) {
  const [section, setSection] = useState<Section>('lifts');
  const [liftId, setLiftId] = useState<string | null>(null);

  return (
    <>
      <Title>Progress</Title>
      <View style={styles.segments} accessibilityRole="tablist">
        {SECTIONS.map((s) => (
          <Pressable
            key={s.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: section === s.id }}
            onPress={() => {
              setSection(s.id);
              setLiftId(null);
            }}
            style={[styles.segment, section === s.id && styles.segmentOn]}
          >
            <Text style={[styles.segmentText, section === s.id && { color: colors.bg }]}>{s.label}</Text>
          </Pressable>
        ))}
      </View>
      {section === 'lifts' ? (
        liftId ? (
          <>
            <View style={styles.backRow}>
              <Chip label="‹ All lifts" onPress={() => setLiftId(null)} />
            </View>
            <Heading>{getExercise(liftId).name}</Heading>
            <ExerciseView key={liftId} exerciseId={liftId} workouts={workouts} unit={unit} />
          </>
        ) : (
          <LiftsOverview workouts={workouts} unit={unit} onOpen={setLiftId} />
        )
      ) : section === 'body' ? (
        <BodyweightView entries={bodyweights} unit={unit} currentWeightKg={currentWeightKg} onLog={onLogWeight} />
      ) : (
        <WeekView workouts={workouts} unit={unit} />
      )}
    </>
  );
}

function LiftsOverview({ workouts, unit, onOpen }: { workouts: Workout[]; unit: Unit; onOpen: (id: string) => void }) {
  const logged = useMemo(() => {
    const ids = new Set(workouts.flatMap((w) => w.exercises.map((e) => e.exerciseId)));
    return allExercises().filter((e) => ids.has(e.id) && !(RANKED_LIFTS as readonly string[]).includes(e.id));
  }, [workouts]);
  const groups = GROUPS.map((group) => ({
    group,
    exercises: logged.filter((e) => e.group === group).sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((g) => g.exercises.length);

  return (
    <>
      <Card>
        <Heading>Ranked lifts</Heading>
        {RANKED_LIFTS.map((id) => {
          const points = progressFor(workouts, id);
          const best = bestOneRepMax(workouts, id);
          return (
            <LiftRow
              key={id}
              name={getExercise(id).name}
              detail={best ? `Est. max ${Math.round(toUnit(best, unit))} ${unit}` : 'Not logged in the last 90 days'}
              values={points.map((p) => toUnit(p.topWeightKg, unit))}
              onPress={points.length ? () => onOpen(id) : null}
            />
          );
        })}
      </Card>
      {groups.length > 0 && <Heading>All exercises</Heading>}
      {groups.map(({ group, exercises }) => (
        <Card key={group}>
          <Body muted>{group}</Body>
          {exercises.map((e) => (
            <ExerciseRow key={e.id} exercise={e} workouts={workouts} unit={unit} onPress={() => onOpen(e.id)} />
          ))}
        </Card>
      ))}
      {!groups.length && <Body muted>Other exercises you log show up here, grouped by muscle.</Body>}
    </>
  );
}

function ExerciseRow({ exercise, workouts, unit, onPress }: {
  exercise: Exercise;
  workouts: Workout[];
  unit: Unit;
  onPress: () => void;
}) {
  const points = progressFor(workouts, exercise.id);
  const last = points[points.length - 1];
  const weighted = points.some((p) => p.topWeightKg > 0);
  const detail = last
    ? `${weighted ? formatWeight(last.topWeightKg, unit) : `${last.totalReps} reps`} · ${shortDate(last.date)}`
    : '';
  return (
    <LiftRow
      name={exercise.name}
      detail={detail}
      values={points.map((p) => (weighted ? toUnit(p.topWeightKg, unit) : p.totalReps))}
      onPress={onPress}
    />
  );
}

function LiftRow({ name, detail, values, onPress }: {
  name: string;
  detail: string;
  values: number[];
  onPress: (() => void) | null;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}. ${detail}`}
      disabled={!onPress}
      onPress={onPress ?? undefined}
      style={({ pressed }) => [styles.liftRow, pressed && { opacity: 0.6 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Body>{name}</Body>
        <Body muted>{detail}</Body>
      </View>
      <Sparkline values={values.slice(-12)} />
      <Text style={[styles.chevron, !onPress && { opacity: 0 }]}>›</Text>
    </Pressable>
  );
}

/** A tiny trend line of the last sessions. */
function Sparkline({ values }: { values: number[] }) {
  const W = 72;
  const H = 28;
  if (!values.length) return <View style={{ width: W }} />;
  const low = Math.min(...values);
  const span = Math.max(...values) - low || 1;
  const x = (i: number) => (values.length === 1 ? W / 2 : 3 + (i / (values.length - 1)) * (W - 6));
  const y = (v: number) => (values.every((n) => n === values[0]) ? H / 2 : H - 3 - ((v - low) / span) * (H - 6));
  return (
    <View aria-hidden>
      <Svg width={W} height={H}>
        <Polyline
        points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}
        stroke={colors.weightLine}
        strokeWidth={2}
        strokeLinejoin="round"
        fill="none"
      />
        <Circle cx={x(values.length - 1)} cy={y(values[values.length - 1])} r={3} fill={colors.weightLine} />
      </Svg>
    </View>
  );
}

function WeekView({ workouts, unit }: { workouts: Workout[]; unit: Unit }) {
  const start = weekStart(new Date()).getTime();
  const thisWeek = workouts.filter((w) => new Date(w.date).getTime() >= start);
  const sets = thisWeek.reduce(
    (n, w) => n + w.exercises.reduce((m, e) => m + e.sets.filter((s) => s.done !== false && !s.warmup && s.reps > 0).length, 0),
    0,
  );
  const records = useMemo(() => {
    const all = recordsByWorkout(workouts);
    return thisWeek.flatMap((w) => all.get(w.id) ?? []);
  }, [workouts]);
  return (
    <>
      <View style={styles.stats}>
        <Stat label="Workouts" value={thisWeek.length} />
        <Stat label="Sets" value={sets} />
        <Stat label="New PRs" value={records.length} />
      </View>
      <MuscleView workouts={workouts} />
      <Card>
        <Heading>Records this week</Heading>
        {records.length ? (
          records.map((r, i) => <Body key={i}>{recordText(r, unit)}</Body>)
        ) : (
          <Body muted>No new records yet this week.</Body>
        )}
      </Card>
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={styles.statValue}>{value}</Text>
      <Body muted>{label}</Body>
    </View>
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

/** A common guideline for growth is roughly 10 to 20 hard sets per muscle per week. */
const TARGET_SETS = 10;

function MuscleView({ workouts }: { workouts: Workout[] }) {
  const balance = useMemo(() => muscleBalance(workouts), [workouts]);
  const scale = Math.max(TARGET_SETS, ...balance.map((b) => Math.max(b.thisWeek, b.average)));
  const behind = balance.filter((b) => b.thisWeek === 0 && b.average >= 2).map((b) => b.group);
  return (
    <Card>
      <Heading>Sets per muscle this week</Heading>
      <Body muted>Working sets, counted by each exercise's main muscle. The line marks {TARGET_SETS} sets, a common weekly target.</Body>
      {balance.map((b) => (
        <View
          key={b.group}
          style={{ gap: 4 }}
          accessible
          accessibilityLabel={`${b.group}: ${b.thisWeek} sets this week, ${b.average} a week before`}
        >
          <View style={styles.row}>
            <Body>{b.group}</Body>
            <Body muted>
              {b.thisWeek} {b.thisWeek === 1 ? 'set' : 'sets'} · usually {b.average}
            </Body>
          </View>
          <View style={styles.track}>
            <View style={[styles.bar, { width: `${(b.thisWeek / scale) * 100}%` }]} />
            <View style={[styles.marker, { left: `${(TARGET_SETS / scale) * 100}%` }]} />
          </View>
        </View>
      ))}
      {behind.length > 0 && <Body>Nothing for {behind.join(' or ').toLowerCase()} yet this week.</Body>}
      <Body muted>"Usually" is your weekly average over the four weeks before this one.</Body>
    </Card>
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
  segments: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: 14, padding: 4, gap: 4 },
  segment: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  segmentOn: { backgroundColor: colors.text },
  segmentText: { color: colors.text, fontSize: 15, fontWeight: '700' },
  backRow: { flexDirection: 'row' },
  liftRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  chevron: { color: colors.muted, fontSize: 24, width: 12 },
  stats: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, backgroundColor: colors.card, borderRadius: 16, padding: 14, gap: 2 },
  statValue: { color: colors.text, fontSize: 26, fontWeight: '800' },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  track: { height: 12, borderRadius: 6, backgroundColor: colors.raised, justifyContent: 'center' },
  bar: { height: 12, borderRadius: 6, backgroundColor: colors.weightLine },
  marker: { position: 'absolute', top: -3, width: 2, height: 18, marginLeft: -1, backgroundColor: colors.text },
});
