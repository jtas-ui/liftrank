import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { generateWorkout } from '../ai';
import { shortDate } from '../Chart';
import {
  allExercises,
  EQUIPMENT,
  type Equipment,
  type Exercise,
  getExercise,
  GROUPS,
  makeCustomExercise,
  type MuscleGroup,
} from '../exercises';
import { AskCoachSheet } from '../AskCoach';
import type { CoachMessage } from '../coachChat';
import { generateProgram } from '../coach';
import { barWeight, platesPerSide } from '../plates';
import { nextSession, type Program, sessionExercises } from '../program';
import { plannedExercise } from '../progression';
import type { Draft } from '../storage';
import type { Effort, LoggedExercise, Profile, SetEntry, Workout, WorkoutRecap } from '../types';
import { warmupSets } from '../warmup';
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
  onCreateExercise: (exercise: Exercise) => void;
  program: Program | null;
  onProgram: (program: Program | null) => void;
  /** Asks the AI coach for a recap of a saved workout and stores it. */
  onRecap: (workoutId: string) => Promise<void>;
  /** The Ask coach chat for the workout in progress. */
  coachMessages: CoachMessage[];
  onCoachMessages: (messages: CoachMessage[]) => void;
}

const PROGRAM_IDEAS = [
  '4 weeks, 3 days a week, get my bench up',
  '8-week beginner full body',
  '4-day upper/lower for size',
];

const EFFORTS: { value: Effort; label: string }[] = [
  { value: 'easy', label: 'Easy' },
  { value: 'good', label: 'Just right' },
  { value: 'hard', label: 'Hard' },
  { value: 'max', label: 'All-out' },
];

const EQUIPMENT_LABEL: Record<Equipment, string> = {
  barbell: 'Barbell',
  dumbbell: 'Dumbbell',
  machine: 'Machine or cable',
  bodyweight: 'Bodyweight',
};

export function TrainScreen(props: Props) {
  return props.draft ? <ActiveWorkout {...props} draft={props.draft} /> : <StartWorkout {...props} />;
}

function newDraft(title: string, exercises: LoggedExercise[], summary?: string, programSession?: string): Draft {
  const now = new Date();
  return {
    workout: { id: now.getTime().toString(36), date: now.toISOString(), title, exercises },
    summary,
    ...(programSession ? { programSession } : {}),
  };
}

function ProgramCard({ program, profile, workouts, onDraft, onProgram }: {
  program: Program;
  profile: Profile;
  workouts: Workout[];
  onDraft: (draft: Draft) => void;
  onProgram: (program: Program | null) => void;
}) {
  const next = nextSession(program);
  const finished = program.sessions.filter((s) => program.done[s.key]).length;
  return (
    <Card>
      <Body muted>Your program</Body>
      <Heading>{program.name}</Heading>
      {program.summary ? <Body muted>{program.summary}</Body> : null}
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${(finished / program.sessions.length) * 100}%` }]} />
      </View>
      <Body muted>
        {finished} of {program.sessions.length} sessions done · {program.weeks} {program.weeks === 1 ? 'week' : 'weeks'},{' '}
        {program.daysPerWeek} days a week
      </Body>
      {next ? (
        <>
          <View style={styles.nextSession}>
            <Body muted>
              Next: week {next.week}, day {next.day}
            </Body>
            <Heading>{next.title}</Heading>
            {next.exercises.map((e, i) => (
              <Body key={i}>
                {getExercise(e.exerciseId).name}: {e.sets} × {e.reps}
                {e.percent ? ` at ${e.percent}%` : ''}
              </Body>
            ))}
          </View>
          <Button
            label={`Start ${next.title}`}
            onPress={() =>
              onDraft(
                newDraft(next.title, sessionExercises(next, workouts, profile.unit), `${program.name}: week ${next.week}, day ${next.day}.`, next.key),
              )
            }
          />
          <View style={styles.wrap}>
            <Chip label="Skip this session" onPress={() => onProgram({ ...program, done: { ...program.done, [next.key]: 'skipped' } })} />
          </View>
        </>
      ) : (
        <Body>Program complete. Nice work. End it to build your next one.</Body>
      )}
      <ConfirmButton label="End program" confirmLabel="Tap again to end it (workouts stay)" onConfirm={() => onProgram(null)} />
    </Card>
  );
}

function BuildProgram({ profile, workouts, apiKey, onProgram }: {
  profile: Profile;
  workouts: Workout[];
  apiKey: string;
  onProgram: (program: Program) => void;
}) {
  const [request, setRequest] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Card>
      <Heading>Build a program with AI</Heading>
      <Body muted>A plan for several weeks. Weights are set from your history each time you start a session.</Body>
      <Field
        accessibilityLabel="Describe the program you want"
        placeholder="Weeks, days a week, and your goal"
        multiline
        maxLength={500}
        value={request}
        onChangeText={setRequest}
        style={{ minHeight: 72, paddingTop: 12, textAlignVertical: 'top' }}
      />
      <View style={styles.wrap}>
        {PROGRAM_IDEAS.map((idea) => (
          <Chip key={idea} label={idea} onPress={() => setRequest(idea)} />
        ))}
      </View>
      {error && <ErrorText>{error}</ErrorText>}
      <Button
        label={busy ? 'Building your program' : 'Build program'}
        busy={busy}
        disabled={!request.trim()}
        onPress={async () => {
          setBusy(true);
          setError(null);
          try {
            onProgram(await generateProgram(request, profile, workouts, apiKey, Platform.OS === 'web'));
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
          } finally {
            setBusy(false);
          }
        }}
      />
      {busy && <Body muted>This takes up to a minute.</Body>}
    </Card>
  );
}

function StartWorkout({ profile, workouts, apiKey, onDraft, onDelete, onOpenProfile, program, onProgram, onRecap }: Props) {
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
      {program && <ProgramCard program={program} profile={profile} workouts={workouts} onDraft={onDraft} onProgram={onProgram} />}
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
      {!program && apiKey && <BuildProgram profile={profile} workouts={workouts} apiKey={apiKey} onProgram={onProgram} />}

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
            onRecap={apiKey ? () => onRecap(w.id) : null}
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

function describeSets(exercise: LoggedExercise, profile: Profile): string {
  const working = exercise.sets.filter((s) => !s.warmup);
  const warmups = exercise.sets.length - working.length;
  const text = working
    .map((s) => (s.weightKg ? `${formatNumber(toUnit(s.weightKg, profile.unit))} × ${s.reps}` : `${s.reps} reps`))
    .join(', ');
  const felt = EFFORTS.find((e) => e.value === exercise.effort)?.label;
  return [text, warmups ? `after ${warmups} warm-up ${warmups === 1 ? 'set' : 'sets'}` : '', felt ? `felt ${felt.toLowerCase()}` : '']
    .filter(Boolean)
    .join(', ');
}

/** The coach's recap, or a button to ask for one when there is an API key. */
export function RecapView({ recap, onRequest, auto = false }: {
  recap?: WorkoutRecap;
  onRequest: (() => Promise<void>) | null;
  /** Ask straight away instead of waiting for a tap. */
  auto?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = async () => {
    if (!onRequest) return;
    setBusy(true);
    setError(null);
    try {
      await onRequest();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (auto && !recap) request();
  }, []);
  if (recap) {
    return (
      <View style={styles.recap}>
        <Body muted>Coach's recap</Body>
        <Heading>{recap.headline}</Heading>
        {recap.points.map((p, i) => (
          <Body key={i}>• {p}</Body>
        ))}
        {recap.nextTime ? <Body muted>Next time: {recap.nextTime}</Body> : null}
      </View>
    );
  }
  if (!onRequest) return null;
  return (
    <>
      <Button
        kind="secondary"
        label={busy ? 'Writing your recap' : error ? 'Try the recap again' : "Get the coach's recap"}
        busy={busy}
        onPress={request}
      />
      {error && <ErrorText>{error}</ErrorText>}
    </>
  );
}

function HistoryCard({ workout, profile, onDelete, onRepeat, onRecap }: {
  workout: Workout;
  profile: Profile;
  onDelete: () => void;
  onRepeat: () => void;
  onRecap: (() => Promise<void>) | null;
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
              <Body muted>{describeSets(e, profile)}</Body>
            </View>
          ))}
          <RecapView recap={workout.recap} onRequest={onRecap} />
          <Button kind="secondary" label="Repeat this workout" onPress={onRepeat} />
          <ConfirmButton label="Delete workout" confirmLabel="Tap again to delete" onConfirm={onDelete} />
        </>
      )}
    </Card>
  );
}

function ActiveWorkout({
  draft,
  profile,
  workouts,
  apiKey,
  onDraft,
  onFinish,
  onSetDone,
  onCreateExercise,
  onOpenProfile,
  coachMessages,
  onCoachMessages,
}: Props & { draft: Draft }) {
  const [picking, setPicking] = useState(false);
  /** Undefined while closed; null when asking about the whole workout. */
  const [askingAbout, setAskingAbout] = useState<string | null | undefined>(undefined);
  const { workout } = draft;
  const doneCount = workout.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done && !s.warmup).length, 0);

  const setExercises = (exercises: LoggedExercise[]) => onDraft({ ...draft, workout: { ...workout, exercises } });
  const updateExercise = (index: number, change: Partial<LoggedExercise>) =>
    setExercises(
      change.sets && !change.sets.some((s) => !s.warmup)
        ? workout.exercises.filter((_, i) => i !== index)
        : workout.exercises.map((e, i) => (i === index ? { ...e, ...change } : e)),
    );
  const addExercise = (id: string) => {
    setExercises([...workout.exercises, plannedExercise(workouts, id, profile.unit)]);
    setPicking(false);
  };

  return (
    <>
      <View style={styles.titleRow}>
        <View style={{ flex: 1 }}>
          <Title>{workout.title}</Title>
        </View>
        <Chip
          label={coachMessages.length ? `Ask coach (${coachMessages.length / 2})` : 'Ask coach'}
          onPress={() => (apiKey ? setAskingAbout(null) : onOpenProfile())}
        />
      </View>
      {!apiKey && <Body muted>Ask coach needs your API key. Add it in Settings.</Body>}
      {draft.summary && <Body muted>{draft.summary}</Body>}
      {workout.exercises.map((exercise, i) => (
        <ExerciseCard
          key={`${exercise.exerciseId}-${i}`}
          exercise={exercise}
          profile={profile}
          onChange={(sets) => updateExercise(i, { sets })}
          onEffort={(effort) => updateExercise(i, { effort })}
          onSetDone={() => onSetDone(exercise.exerciseId)}
          onAsk={apiKey ? () => setAskingAbout(exercise.exerciseId) : null}
        />
      ))}
      {apiKey && (
        <AskCoachSheet
          visible={askingAbout !== undefined}
          focusId={askingAbout ?? null}
          workout={workout}
          profile={profile}
          history={workouts}
          apiKey={apiKey}
          messages={coachMessages}
          onMessages={onCoachMessages}
          onClose={() => setAskingAbout(undefined)}
        />
      )}
      <Button kind="secondary" label="Add exercise" onPress={() => setPicking(true)} />
      <Button label="Finish workout" disabled={doneCount === 0} onPress={onFinish} />
      {doneCount === 0 && <Body muted>Tick off at least one set to finish.</Body>}
      <ConfirmButton label="Discard workout" confirmLabel="Tap again to discard" onConfirm={() => onDraft(null)} />

      <Modal visible={picking} animationType="slide" onRequestClose={() => setPicking(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 8 }}>
            <Title>Add exercise</Title>
            <Button kind="secondary" label="Cancel" onPress={() => setPicking(false)} />
            <CreateExercise
              onCreate={(exercise) => {
                onCreateExercise(exercise);
                addExercise(exercise.id);
              }}
            />
            {[...allExercises()]
              .sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || a.name.localeCompare(b.name))
              .map((e) => (
                <Pressable key={e.id} accessibilityRole="button" style={styles.pickRow} onPress={() => addExercise(e.id)}>
                  <Body>{e.name}</Body>
                  <Body muted>{e.custom ? `${e.group}, yours` : e.group}</Body>
                </Pressable>
              ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

function CreateExercise({ onCreate }: { onCreate: (exercise: Exercise) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [group, setGroup] = useState<MuscleGroup>('Chest');
  const [equipment, setEquipment] = useState<Equipment>('machine');
  const [error, setError] = useState<string | null>(null);
  if (!open) return <Button kind="secondary" label="Create your own exercise" onPress={() => setOpen(true)} />;
  return (
    <Card>
      <Heading>New exercise</Heading>
      <Field accessibilityLabel="Exercise name" placeholder="Name, like Hack Squat" maxLength={40} value={name} onChangeText={setName} />
      <Body muted>Main muscle</Body>
      <View style={styles.wrap}>
        {GROUPS.map((g) => (
          <Chip key={g} label={g} selected={group === g} onPress={() => setGroup(g)} />
        ))}
      </View>
      <Body muted>Equipment</Body>
      <View style={styles.wrap}>
        {EQUIPMENT.map((e) => (
          <Chip key={e} label={EQUIPMENT_LABEL[e]} selected={equipment === e} onPress={() => setEquipment(e)} />
        ))}
      </View>
      {error && <ErrorText>{error}</ErrorText>}
      <Button
        label="Create and add"
        disabled={!name.trim()}
        onPress={() => {
          try {
            onCreate(makeCustomExercise(name, group, equipment));
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Could not create the exercise.');
          }
        }}
      />
    </Card>
  );
}

function ExerciseCard({ exercise, profile, onChange, onEffort, onSetDone, onAsk }: {
  exercise: LoggedExercise;
  profile: Profile;
  onChange: (sets: SetEntry[]) => void;
  onEffort: (effort: Effort | undefined) => void;
  onSetDone: () => void;
  /** Opens Ask coach about this exercise; null without an API key. */
  onAsk: (() => void) | null;
}) {
  const info = getExercise(exercise.exerciseId);
  const { sets } = exercise;
  const { unit } = profile;
  const [showPlates, setShowPlates] = useState(false);
  const heaviest = Math.max(...sets.map((s) => s.weightKg));
  const hasWarmups = sets.some((s) => s.warmup);
  const workingDone = sets.some((s) => s.done && !s.warmup);
  const suggestedWarmups = hasWarmups ? [] : warmupSets(heaviest, info, unit);
  let working = 0;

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
        const name = set.warmup ? `Warm-up ${i + 1}` : `Set ${++working}`;
        return (
          <View key={i} style={styles.setRow}>
            <Text style={[styles.setNumber, set.warmup && { color: colors.repsLine }]} accessibilityLabel={name}>
              {set.warmup ? 'W' : working}
            </Text>
            <NumberField
              label={`${name} weight in ${unit}`}
              decimal
              blankZero
              value={toUnit(set.weightKg, unit)}
              onChange={(v) => setWeight(i, v)}
              style={styles.cell}
            />
            <NumberField
              label={`${name} reps`}
              blankZero
              value={set.reps}
              onChange={(v) => update(i, { reps: v ?? 0 })}
              style={styles.cell}
            />
            <Pressable
              accessibilityRole="checkbox"
              accessibilityLabel={`${name} done`}
              accessibilityState={{ checked: set.done, disabled: !ready }}
              disabled={!ready}
              onPress={() => {
                update(i, { done: !set.done });
                // Warm-ups need only a short breather, so they don't start the rest timer.
                if (!set.done && !set.warmup) onSetDone();
              }}
              style={[styles.check, set.done && ready && { backgroundColor: colors.good, borderColor: colors.good }, !ready && { opacity: 0.4 }]}
            >
              <Text style={styles.checkMark}>{set.done && ready ? '✓' : ''}</Text>
            </Pressable>
          </View>
        );
      })}
      {showPlates && <PlateLine weightKg={heaviest} profile={profile} />}
      {!hasWarmups && heaviest <= 0 && info.equipment !== 'bodyweight' && (
        <Body muted>Enter your working weight to get warm-up sets.</Body>
      )}
      <View style={styles.wrap}>
        <Chip label="Add set" onPress={() => onChange([...sets, { ...sets[sets.length - 1], warmup: undefined, done: false }])} />
        <Chip
          label={working > 1 || sets[sets.length - 1].warmup ? 'Remove set' : 'Remove exercise'}
          onPress={() => onChange(sets.slice(0, -1))}
        />
        {info.equipment !== 'bodyweight' && !hasWarmups && (
          <Chip
            label="Add warm-up"
            disabled={suggestedWarmups.length === 0}
            hint={heaviest > 0 ? 'Already about as light as it gets' : 'Enter your working weight first'}
            onPress={() => onChange([...suggestedWarmups, ...sets])}
          />
        )}
        {info.equipment === 'barbell' && heaviest > 0 && (
          <Chip label="Plates" selected={showPlates} onPress={() => setShowPlates(!showPlates)} />
        )}
        {onAsk && <Chip label="Ask about this" onPress={onAsk} />}
      </View>
      {workingDone && (
        <View style={styles.effort} accessibilityRole="radiogroup" accessibilityLabel="How hard was that?">
          <Body muted>How hard was that? Your next suggestion uses this.</Body>
          <View style={styles.wrap}>
            {EFFORTS.map((e) => (
              <Chip
                key={e.value}
                label={e.label}
                selected={exercise.effort === e.value}
                onPress={() => onEffort(exercise.effort === e.value ? undefined : e.value)}
              />
            ))}
          </View>
        </View>
      )}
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
        {total} {unit} with a {barWeight(unit)} {unit} bar. Each side: {load.perSide.map(formatNumber).join(' + ')}
      </Body>
      {load.leftover > 0 && <Body muted>That leaves {formatNumber(load.leftover)} {unit} per side that your plates can't make.</Body>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  plates: { backgroundColor: colors.raised, borderRadius: 10, padding: 12, gap: 4 },
  effort: { gap: 8, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 12 },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.raised, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4, backgroundColor: colors.accent },
  nextSession: { backgroundColor: colors.raised, borderRadius: 12, padding: 12, gap: 4 },
  recap: { backgroundColor: colors.raised, borderRadius: 12, padding: 12, gap: 6, alignSelf: 'stretch' },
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
