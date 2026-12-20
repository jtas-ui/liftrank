import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Exercise } from '../exercises';
import type { Profile, Sex, Unit, Workout } from '../types';
import { Body, Button, Card, Chip, ConfirmButton, ErrorText, Field, Heading, NumberField, Title } from '../ui';
import { fromUnit, toUnit } from '../units';

const CM_PER_INCH = 2.54;

export function ProfileScreen({
  profile,
  hasApiKey,
  onSave,
  onSaveApiKey,
  hasSampleData,
  onLoadSampleData,
  onRemoveSampleData,
  workoutCount,
  onExport,
  onRestore,
  customExercises,
  workouts,
  onRemoveCustomExercise,
}: {
  /** Null on first launch. */
  profile: Profile | null;
  hasApiKey: boolean;
  onSave: (profile: Profile) => void;
  onSaveApiKey: (key: string | null) => Promise<void>;
  hasSampleData: boolean;
  onLoadSampleData: () => void;
  onRemoveSampleData: () => void;
  workoutCount: number;
  onExport: () => Promise<void>;
  /** Resolves to a message for the user, or null if they cancelled. */
  onRestore: () => Promise<string | null>;
  customExercises: Exercise[];
  workouts: Workout[];
  onRemoveCustomExercise: (id: string) => void;
}) {
  const [sex, setSex] = useState<Sex | null>(profile?.sex ?? null);
  const [unit, setUnit] = useState<Unit>(profile?.unit ?? 'lb');
  const [age, setAge] = useState<number | null>(profile?.age ?? null);
  const [heightCm, setHeightCm] = useState<number | null>(profile?.heightCm ?? null);
  const [weightKg, setWeightKg] = useState<number | null>(profile?.weightKg ?? null);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);

  const totalInches = heightCm === null ? null : Math.round(heightCm / CM_PER_INCH);
  const feet = totalInches === null ? null : Math.floor(totalInches / 12);
  const inches = totalInches === null ? null : totalInches % 12;
  const setImperial = (ft: number | null, inch: number | null) =>
    setHeightCm(ft === null && inch === null ? null : ((ft ?? 0) * 12 + (inch ?? 0)) * CM_PER_INCH);

  const save = () => {
    const fail = (text: string) => setMessage({ error: true, text });
    if (!sex) return fail('Pick male or female. The strength formula needs one of the two.');
    if (age === null || age < 13 || age > 100) return fail('Enter an age from 13 to 100.');
    if (heightCm === null || heightCm < 120 || heightCm > 230) return fail('Enter your full height.');
    if (weightKg === null || weightKg < 35 || weightKg > 250) return fail('Enter your body weight.');
    setMessage({ error: false, text: 'Saved.' });
    onSave({ sex, unit, age, heightCm, weightKg });
  };

  return (
    <>
      <Title>{profile ? 'Profile' : 'Set up your profile'}</Title>
      <Card>
        <Body muted>Your rank compares your lifts with other lifters of your size, sex and age.</Body>
        <View style={styles.row}>
          <Chip label="Male" selected={sex === 'male'} onPress={() => setSex('male')} />
          <Chip label="Female" selected={sex === 'female'} onPress={() => setSex('female')} />
        </View>
        <View style={styles.row}>
          <Chip label="lb, ft" selected={unit === 'lb'} onPress={() => setUnit('lb')} />
          <Chip label="kg, cm" selected={unit === 'kg'} onPress={() => setUnit('kg')} />
        </View>
        <Labeled label="Age">
          <NumberField label="Age" value={age} onChange={setAge} style={styles.number} />
        </Labeled>
        {unit === 'lb' ? (
          <Labeled label="Height">
            <NumberField label="Height, feet" value={feet} onChange={(v) => setImperial(v, inches)} style={styles.number} />
            <Body muted>ft</Body>
            <NumberField label="Height, inches" blankZero value={inches} onChange={(v) => setImperial(feet, v)} style={styles.number} />
            <Body muted>in</Body>
          </Labeled>
        ) : (
          <Labeled label="Height">
            <NumberField label="Height, centimeters" value={heightCm === null ? null : Math.round(heightCm)} onChange={setHeightCm} style={styles.number} />
            <Body muted>cm</Body>
          </Labeled>
        )}
        <Labeled label="Body weight">
          <NumberField
            label="Body weight"
            decimal
            value={weightKg === null ? null : toUnit(weightKg, unit)}
            onChange={(v) => setWeightKg(v === null ? null : fromUnit(v, unit))}
            style={styles.number}
          />
          <Body muted>{unit}</Body>
        </Labeled>
        {message && (message.error ? <ErrorText>{message.text}</ErrorText> : <Body>{message.text}</Body>)}
        <Button label={profile ? 'Save' : 'Continue'} onPress={save} />
      </Card>
      {profile && <BackupCard workoutCount={workoutCount} onExport={onExport} onRestore={onRestore} />}
      {profile && customExercises.length > 0 && (
        <CustomExercisesCard exercises={customExercises} workouts={workouts} onRemove={onRemoveCustomExercise} />
      )}
      {!profile && <RestoreOnSetup onRestore={onRestore} />}
      {profile && <ApiKeyCard hasApiKey={hasApiKey} onSaveApiKey={onSaveApiKey} />}
      {profile && (
        <Card>
          <Heading>Sample data</Heading>
          {hasSampleData ? (
            <>
              <Body muted>Six weeks of sample workouts are loaded. Removing them keeps anything you logged yourself.</Body>
              <ConfirmButton label="Remove sample workouts" confirmLabel="Tap again to remove" onConfirm={onRemoveSampleData} />
            </>
          ) : (
            <>
              <Body muted>
                Try every screen before you train: this adds six weeks of sample workouts sized to your profile. Remove
                them here any time.
              </Body>
              <Button kind="secondary" label="Load sample workouts" onPress={onLoadSampleData} />
            </>
          )}
        </Card>
      )}
    </>
  );
}

type Status = { error: boolean; text: string } | null;

function StatusText({ status }: { status: Status }) {
  if (!status) return null;
  return status.error ? <ErrorText>{status.text}</ErrorText> : <Body>{status.text}</Body>;
}

async function run(action: () => Promise<string | null>, setStatus: (s: Status) => void) {
  try {
    const text = await action();
    if (text) setStatus({ error: false, text });
  } catch (e) {
    setStatus({ error: true, text: e instanceof Error ? e.message : 'Something went wrong.' });
  }
}

function BackupCard({ workoutCount, onExport, onRestore }: {
  workoutCount: number;
  onExport: () => Promise<void>;
  onRestore: () => Promise<string | null>;
}) {
  const [status, setStatus] = useState<Status>(null);
  return (
    <Card>
      <Heading>Backup</Heading>
      <Body muted>
        Your {workoutCount} {workoutCount === 1 ? 'workout lives' : 'workouts live'} only on this phone. Save a backup to
        Files or iCloud Drive now and then, so deleting the app never loses them.
      </Body>
      <Button
        kind="secondary"
        label="Save a backup"
        onPress={() => run(async () => (await onExport(), null), setStatus)}
      />
      <ConfirmButton
        label="Restore from a backup"
        confirmLabel="Tap again: this replaces your current data"
        onConfirm={() => run(onRestore, setStatus)}
      />
      <StatusText status={status} />
    </Card>
  );
}

function CustomExercisesCard({ exercises, workouts, onRemove }: {
  exercises: Exercise[];
  workouts: Workout[];
  onRemove: (id: string) => void;
}) {
  return (
    <Card>
      <Heading>Your exercises</Heading>
      {exercises.map((e) => {
        const uses = workouts.filter((w) => w.exercises.some((x) => x.exerciseId === e.id)).length;
        return (
          <View key={e.id} style={{ gap: 6 }}>
            <Body>{e.name}</Body>
            <Body muted>
              {e.group}, {e.equipment}.{' '}
              {uses ? `In ${uses} ${uses === 1 ? 'workout' : 'workouts'}, so it stays.` : 'Not used yet.'}
            </Body>
            {!uses && <ConfirmButton label={`Remove ${e.name}`} confirmLabel="Tap again to remove" onConfirm={() => onRemove(e.id)} />}
          </View>
        );
      })}
      <Body muted>Create more from Add exercise during a workout.</Body>
    </Card>
  );
}

function RestoreOnSetup({ onRestore }: { onRestore: () => Promise<string | null> }) {
  const [status, setStatus] = useState<Status>(null);
  return (
    <Card>
      <Body muted>Reinstalled the app? Restore your backup instead.</Body>
      <Button kind="secondary" label="Restore from a backup" onPress={() => run(onRestore, setStatus)} />
      <StatusText status={status} />
    </Card>
  );
}

function ApiKeyCard({ hasApiKey, onSaveApiKey }: {
  hasApiKey: boolean;
  onSaveApiKey: (key: string | null) => Promise<void>;
}) {
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const store = async (value: string | null) => {
    setError(null);
    try {
      await onSaveApiKey(value);
      setKey('');
    } catch {
      setError('Could not save the key on this phone.');
    }
  };
  return (
    <Card>
      <Heading>AI workouts</Heading>
      <Body muted>
        {hasApiKey
          ? 'Your Anthropic API key is saved on this phone. When you ask for a workout, your request, profile and recent lifts are sent to Anthropic.'
          : 'Paste an Anthropic API key to turn on AI workouts. It stays on this phone, and each workout you generate is billed to your Anthropic account.'}
      </Body>
      {hasApiKey ? (
        <Button kind="danger" label="Remove key" onPress={() => store(null)} />
      ) : (
        <>
          <Field
            accessibilityLabel="Anthropic API key"
            placeholder="API key"
            value={key}
            onChangeText={setKey}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Button kind="secondary" label="Save key" disabled={!key.trim()} onPress={() => store(key.trim())} />
        </>
      )}
      {error && <ErrorText>{error}</ErrorText>}
    </Card>
  );
}

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Body>{label}</Body>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  number: { width: 72, textAlign: 'center' },
});
