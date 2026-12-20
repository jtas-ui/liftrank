import { useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { generateWorkout } from '../ai';
import { shortDate } from '../Chart';
import { EXERCISES, getExercise } from '../exercises';
import { BAR, platesPerSide } from '../plates';
import { plannedExercise } from '../progression';
import type { Draft } from '../storage';
import type { LoggedExercise, Profile, SetEntry, Workout } from '../types';
import { Body, Button, Card, Chip, colors, ConfirmButton, ErrorText, Field, Heading, NumberField, Title } from '../ui';
import { formatNumber, fromUnit, toUnit } from '../units';

const IDEAS = ['45 minute push day', 'Heavy squat and deadlift', 'Full body, dumbbells only', 'Light recovery session'];

interface Props {
  profile: Profile;
  workouts: Workout[];
  draft: Draft | null;
  apiKey: string | null;
  onDraft: (draft: Draft | null) => void;
  onFinish: () => void;
  /** A set was just ticked off; starts the rest timer. */
  onSetDone: (exerciseId: string) => void;
  onDelete: (id: string) => void;
  onOpenProfile: () => void;
}

export function TrainScreen(props: Props) {
  return props.draft ? <ActiveWorkout {...props} draft={props.draft} /> : <StartWorkout {...props} />;
}

function newDraft(title: string, exercises: LoggedExercise[], summary?: string): Draft {
  const now = new Date();
  return { workout: { id: now.getTime().toString(36), date: now.toISOString(), title, exercises }, summary };
}

function StartWorkout({ profile, workouts, apiKey, onDraft, onDelete, onOpenProfile }: Props) {
  const [request, setRequest] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generate = async () => {
    if (!apiKey) return;
    setBusy(true);
    setError(null);
    try {
      const plan = await generateWorkout(request, profile, workouts, apiKey, Platform.OS === 'web');
      onDraft(newDraft(plan.title, plan.exercises, plan.summary));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
      setBusy(false);
    }
  };

  return (
    <>
      <Title>Train</Title>
      <Card>
        <Heading>Build a workout with AI</Heading>
        {apiKey ? (
          <>
            <Field
              accessibilityLabel="Describe the workout you want"
              placeholder="What do you want to train today?"
              multiline
              maxLength={500}
              value={request}
              onChangeText={setRequest}
              style={{ minHeight: 88, paddingTop: 12, textAlignVertical: 'top' }}
            />
            <View style={styles.wrap}>
              {IDEAS.map((idea) => (
                <Chip key={idea} label={idea} onPress={() => setRequest(idea)} />
              ))}
            </View>
            {error && <ErrorText>{error}</ErrorText>}
            <Button label={busy ? 'Building your workout' : 'Build workout'} busy={busy} disabled={!request.trim()} onPress={generate} />
          </>
        ) : (
          <>
            <Body muted>Add an API key in your profile to describe a workout and have it built from your history.</Body>
            <Button kind="secondary" label="Open profile" onPress={onOpenProfile} />
          </>
        )}
      </Card>
      <Button kind="secondary" label="Start an empty workout" disabled={busy} onPress={() => onDraft(newDraft('Workout', []))} />

      {workouts.length > 0 && <Heading>History</Heading>}
      {[...workouts]
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((w) => (
          <HistoryCard
            key={w.id}
            workout={w}
            profile={profile}
            onDelete={() => onDelete(w.id)}
            onRepeat={() => onDraft(repeatWorkout(w, workouts, profile))}
          />
        ))}
    </>
  );
}

/** Same exercises in the same order, with weights and reps moved on by the progression rules. */
function repeatWorkout(workout: Workout, workouts: Workout[], profile: Profile): Draft {
  const ids = [...new Set(workout.exercises.map((e) => e.exerciseId))];
  return newDraft(
    workout.title.replace(/ \(sample\)$/, ''),
    ids.map((id) => plannedExercise(workouts, id, profile.unit)),
  );
}

function describeSets(sets: SetEntry[], profile: Profile): string {
  return sets
    .map((s) => (s.weightKg ? `${formatNumber(toUnit(s.weightKg, profile.unit))} × ${s.reps}` : `${s.reps} reps`))
    .join(', ');
}

function HistoryCard({ workout, profile, onDelete, onRepeat }: {
  workout: Workout;
  profile: Profile;
  onDelete: () => void;
  onRepeat: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={styles.between}>
        <View style={{ flex: 1 }}>
          <Heading>{workout.title}</Heading>
          <Body muted>
            {shortDate(workout.date)}, {workout.exercises.length} {workout.exercises.length === 1 ? 'exercise' : 'exercises'}
          </Body>
        </View>
        <Body muted>{open ? 'Hide' : 'Show'}</Body>
      </Pressable>
      {open && (
        <>
          {workout.exercises.map((e, i) => (
            <View key={i}>
              <Body>{getExercise(e.exerciseId).name}</Body>
              <Body muted>{describeSets(e.sets, profile)}</Body>
            </View>
          ))}
          <Button kind="secondary" label="Repeat this workout" onPress={onRepeat} />
          <ConfirmButton label="Delete workout" confirmLabel="Tap again to delete" onConfirm={onDelete} />
        </>
      )}
    </Card>
  );
}

function ActiveWorkout({ draft, profile, workouts, onDraft, onFinish, onSetDone }: Props & { draft: Draft }) {
  const [picking, setPicking] = useState(false);
  const { workout } = draft;
  const doneCount = workout.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);

  const setExercises = (exercises: LoggedExercise[]) => onDraft({ ...draft, workout: { ...workout, exercises } });
  const updateSets = (index: number, sets: SetEntry[]) =>
    setExercises(
      sets.length
        ? workout.exercises.map((e, i) => (i === index ? { ...e, sets } : e))
        : workout.exercises.filter((_, i) => i !== index),
    );

  return (
    <>
      <Title>{workout.title}</Title>
      {draft.summary && <Body muted>{draft.summary}</Body>}
      {workout.exercises.map((exercise, i) => (
        <ExerciseCard
          key={`${exercise.exerciseId}-${i}`}
          exercise={exercise}
          profile={profile}
          onChange={(sets) => updateSets(i, sets)}
          onSetDone={() => onSetDone(exercise.exerciseId)}
        />
      ))}
      <Button kind="secondary" label="Add exercise" onPress={() => setPicking(true)} />
      <Button label="Finish workout" disabled={doneCount === 0} onPress={onFinish} />
      {doneCount === 0 && <Body muted>Tick off at least one set to finish.</Body>}
      <ConfirmButton label="Discard workout" confirmLabel="Tap again to discard" onConfirm={() => onDraft(null)} />

      <Modal visible={picking} animationType="slide" onRequestClose={() => setPicking(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 8 }}>
            <Title>Add exercise</Title>
            <Button kind="secondary" label="Cancel" onPress={() => setPicking(false)} />
            {EXERCISES.map((e) => (
              <Pressable
                key={e.id}
                accessibilityRole="button"
                style={styles.pickRow}
                onPress={() => {
                  setExercises([...workout.exercises, plannedExercise(workouts, e.id, profile.unit)]);
                  setPicking(false);
                }}
              >
                <Body>{e.name}</Body>
                <Body muted>{e.group}</Body>
              </Pressable>
            ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

function ExerciseCard({ exercise, profile, onChange, onSetDone }: {
  exercise: LoggedExercise;
  profile: Profile;
  onChange: (sets: SetEntry[]) => void;
  onSetDone: () => void;
}) {
  const info = getExercise(exercise.exerciseId);
  const { sets } = exercise;
  const { unit } = profile;
  const [showPlates, setShowPlates] = useState(false);
  const heaviest = Math.max(...sets.map((s) => s.weightKg));

  const setWeight = (index: number, value: number | null) => {
    const weightKg = value === null ? 0 : fromUnit(value, unit);
    const before = sets[index].weightKg;
    // Carry a changed weight into the sets still to come. The planned rep target was for the old
    // weight, so it no longer says whether the lifter hit or missed.
    onChange(
      sets.map((s, i) =>
        i === index || (i > index && !s.done && s.weightKg === before) ? { ...s, weightKg, targetReps: undefined } : s,
      ),
    );
  };
  const update = (index: number, change: Partial<SetEntry>) =>
    onChange(sets.map((s, i) => (i === index ? { ...s, ...change } : s)));

  return (
    <Card>
      <Heading>{info.name}</Heading>
      {exercise.note && <Body muted>{exercise.note}</Body>}
      <View style={styles.setRow}>
        <Text style={[styles.setNumber, styles.columnLabel]}>Set</Text>
        <Text style={[styles.cell, styles.columnLabel]}>{info.equipment === 'bodyweight' ? `Added ${unit}` : unit}</Text>
        <Text style={[styles.cell, styles.columnLabel]}>Reps</Text>
        <View style={{ width: 44 }} />
      </View>
      {sets.map((set, i) => {
        const ready = set.reps > 0 && (set.weightKg > 0 || info.equipment === 'bodyweight');
        return (
          <View key={i} style={styles.setRow}>
            <Text style={styles.setNumber}>{i + 1}</Text>
            <NumberField
              label={`Set ${i + 1} weight in ${unit}`}
              decimal
              blankZero
              value={toUnit(set.weightKg, unit)}
              onChange={(v) => setWeight(i, v)}
              style={styles.cell}
            />
            <NumberField
              label={`Set ${i + 1} reps`}
              blankZero
              value={set.reps}
              onChange={(v) => update(i, { reps: v ?? 0 })}
              style={styles.cell}
            />
            <Pressable
              accessibilityRole="checkbox"
              accessibilityLabel={`Set ${i + 1} done`}
              accessibilityState={{ checked: set.done, disabled: !ready }}
              disabled={!ready}
              onPress={() => {
                update(i, { done: !set.done });
                if (!set.done) onSetDone();
              }}
              style={[styles.check, set.done && ready && { backgroundColor: colors.good, borderColor: colors.good }, !ready && { opacity: 0.4 }]}
            >
              <Text style={styles.checkMark}>{set.done && ready ? '✓' : ''}</Text>
            </Pressable>
          </View>
        );
      })}
      {showPlates && <PlateLine weightKg={heaviest} profile={profile} />}
      <View style={styles.wrap}>
        <Chip label="Add set" onPress={() => onChange([...sets, { ...sets[sets.length - 1], done: false }])} />
        <Chip label={sets.length > 1 ? 'Remove set' : 'Remove exercise'} onPress={() => onChange(sets.slice(0, -1))} />
        {info.equipment === 'barbell' && heaviest > 0 && (
          <Chip label="Plates" selected={showPlates} onPress={() => setShowPlates(!showPlates)} />
        )}
      </View>
    </Card>
  );
}

function PlateLine({ weightKg, profile }: { weightKg: number; profile: Profile }) {
  const { unit } = profile;
  const load = platesPerSide(weightKg, unit);
  const total = formatNumber(toUnit(weightKg, unit));
  if (!load) return <Body>{total} {unit}: just the empty bar.</Body>;
  return (
    <View style={styles.plates}>
      <Body>
        {total} {unit} with a {BAR[unit]} {unit} bar. Each side: {load.perSide.map(formatNumber).join(' + ')}
      </Body>
      {load.leftover > 0 && <Body muted>That leaves {formatNumber(load.leftover)} {unit} per side that plates can't make.</Body>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  plates: { backgroundColor: colors.raised, borderRadius: 10, padding: 12, gap: 4 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  pickRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  setNumber: { width: 28, color: colors.muted, fontSize: 15, textAlign: 'center' },
  columnLabel: { color: colors.muted, fontSize: 13 },
  cell: { flex: 1, minWidth: 0, textAlign: 'center' },
  check: {
    width: 44,
    height: 44,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkMark: { color: colors.bg, fontSize: 22, fontWeight: '800' },
});
