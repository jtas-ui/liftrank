import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import type { Exercise } from '../exercises';
import { formatClock } from '../rest';
import {
  BAR_CHOICES,
  PLATE_CHOICES,
  REST_BIG_CHOICES,
  REST_OTHER_CHOICES,
  type Settings,
} from '../settings';
import type { Unit, Workout } from '../types';
import { Body, Button, Card, Chip, colors, ConfirmButton, ErrorText, Field, Heading, Title } from '../ui';
import { formatNumber } from '../units';

export type Status = { error: boolean; text: string } | null;

export function StatusText({ status }: { status: Status }) {
  if (!status) return null;
  return status.error ? <ErrorText>{status.text}</ErrorText> : <Body>{status.text}</Body>;
}

export async function run(action: () => Promise<string | null>, setStatus: (s: Status) => void) {
  try {
    const text = await action();
    if (text) setStatus({ error: false, text });
  } catch (e) {
    setStatus({ error: true, text: e instanceof Error ? e.message : 'Something went wrong.' });
  }
}

export function SettingsScreen(props: {
  unit: Unit;
  settings: Settings;
  onSettings: (next: Settings) => void;
  onUnit: (unit: Unit) => void;
  hasApiKey: boolean;
  onSaveApiKey: (key: string | null) => Promise<void>;
  workoutCount: number;
  onExport: () => Promise<void>;
  onRestore: () => Promise<string | null>;
  customExercises: Exercise[];
  workouts: Workout[];
  onRemoveCustomExercise: (id: string) => void;
  hasSampleData: boolean;
  onLoadSampleData: () => void;
  onRemoveSampleData: () => void;
  onDeleteAll: () => Promise<void>;
  onBack: () => void;
}) {
  const { unit, settings: s, onSettings } = props;
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => onSettings({ ...s, [key]: value });
  const step = (unit === 'lb' ? 5 : 2.5) / (s.smallSteps ? 2 : 1);
  const owned = s.plates[unit];
  const togglePlate = (plate: number) => {
    const next = owned.includes(plate) ? owned.filter((p) => p !== plate) : [...owned, plate].sort((a, b) => b - a);
    // Keep at least one plate, or the calculator has nothing to work with.
    if (next.length) set('plates', { ...s.plates, [unit]: next });
  };

  return (
    <>
      <View style={styles.titleRow}>
        <View style={{ flex: 1 }}>
          <Title>Settings</Title>
        </View>
        <Chip label="Done" onPress={props.onBack} />
      </View>

      <Card>
        <Heading>Units</Heading>
        <View style={styles.wrap}>
          <Chip label="lb, ft" selected={unit === 'lb'} onPress={() => props.onUnit('lb')} />
          <Chip label="kg, cm" selected={unit === 'kg'} onPress={() => props.onUnit('kg')} />
        </View>
      </Card>

      <Card>
        <Heading>Lifting</Heading>
        <Body muted>Smallest weight jump</Body>
        <View style={styles.wrap}>
          <Chip label={`${unit === 'lb' ? 5 : 2.5} ${unit}`} selected={!s.smallSteps} onPress={() => set('smallSteps', false)} />
          <Chip
            label={`${unit === 'lb' ? 2.5 : 1.25} ${unit}`}
            selected={s.smallSteps}
            onPress={() => set('smallSteps', true)}
          />
        </View>
        <Body muted>
          Suggestions and weights round to {formatNumber(step)} {unit}. Use the smaller jump if you have small plates.
        </Body>
        <Body muted>Bar weight</Body>
        <View style={styles.wrap}>
          {BAR_CHOICES[unit].map((b) => (
            <Chip key={b} label={`${b} ${unit}`} selected={s.bar[unit] === b} onPress={() => set('bar', { ...s.bar, [unit]: b })} />
          ))}
        </View>
        <Body muted>Plates you have (for the plate calculator)</Body>
        <View style={styles.wrap}>
          {PLATE_CHOICES[unit].map((p) => (
            <Chip key={p} label={String(p)} selected={owned.includes(p)} onPress={() => togglePlate(p)} />
          ))}
        </View>
        <Toggle
          label="Add warm-ups automatically"
          detail="Puts warm-up sets before the first barbell lift of each workout."
          value={s.autoWarmups}
          onChange={(v) => set('autoWarmups', v)}
        />
      </Card>

      <Card>
        <Heading>Rest timer</Heading>
        <Toggle label="Start after each set" value={s.restTimer} onChange={(v) => set('restTimer', v)} />
        {s.restTimer && (
          <>
            <Body muted>Barbell lifts</Body>
            <View style={styles.wrap}>
              {REST_BIG_CHOICES.map((sec) => (
                <Chip key={sec} label={formatClock(sec)} selected={s.restBig === sec} onPress={() => set('restBig', sec)} />
              ))}
            </View>
            <Body muted>Everything else</Body>
            <View style={styles.wrap}>
              {REST_OTHER_CHOICES.map((sec) => (
                <Chip key={sec} label={formatClock(sec)} selected={s.restOther === sec} onPress={() => set('restOther', sec)} />
              ))}
            </View>
            <Toggle label="Vibrate when rest is over" value={s.restVibrate} onChange={(v) => set('restVibrate', v)} />
          </>
        )}
      </Card>

      <Card>
        <Heading>AI coach</Heading>
        <ApiKeyField hasApiKey={props.hasApiKey} onSaveApiKey={props.onSaveApiKey} />
        <Toggle
          label="Recap after every workout"
          detail="Off: get one from the button on the result screen or in history instead."
          value={s.autoRecap}
          onChange={(v) => set('autoRecap', v)}
        />
      </Card>

      <Card>
        <Heading>Feel</Heading>
        <Toggle label="Haptics" value={s.haptics} onChange={(v) => set('haptics', v)} />
        <Toggle label="Confetti for records and rank-ups" value={s.confetti} onChange={(v) => set('confetti', v)} />
      </Card>

      <BackupCard workoutCount={props.workoutCount} onExport={props.onExport} onRestore={props.onRestore} />
      {props.customExercises.length > 0 && (
        <CustomExercisesCard exercises={props.customExercises} workouts={props.workouts} onRemove={props.onRemoveCustomExercise} />
      )}
      <Card>
        <Heading>Sample data</Heading>
        {props.hasSampleData ? (
          <>
            <Body muted>Six weeks of sample workouts are loaded. Removing them keeps anything you logged yourself.</Body>
            <ConfirmButton label="Remove sample workouts" confirmLabel="Tap again to remove" onConfirm={props.onRemoveSampleData} />
          </>
        ) : (
          <>
            <Body muted>Try every screen before you train: this adds six weeks of sample workouts sized to your profile.</Body>
            <Button kind="secondary" label="Load sample workouts" onPress={props.onLoadSampleData} />
          </>
        )}
      </Card>
      <DeleteAllCard onDeleteAll={props.onDeleteAll} />
    </>
  );
}

function Toggle({ label, detail, value, onChange }: {
  label: string;
  detail?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.toggle}>
      <View style={{ flex: 1, gap: 2 }}>
        <Body>{label}</Body>
        {detail && <Body muted>{detail}</Body>}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.good, false: colors.line }}
        thumbColor={colors.text}
      />
    </View>
  );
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
      <Button kind="secondary" label="Save a backup" onPress={() => run(async () => (await onExport(), null), setStatus)} />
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

function ApiKeyField({ hasApiKey, onSaveApiKey }: {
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
    <>
      <Body muted>
        {hasApiKey
          ? 'Your Anthropic API key is saved on this phone. AI workouts, programs, recaps and Ask coach send your request, profile and recent lifts to Anthropic.'
          : 'Paste an Anthropic API key to turn on AI workouts, programs, recaps and Ask coach. It stays on this phone, and use is billed to your Anthropic account.'}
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
    </>
  );
}

function DeleteAllCard({ onDeleteAll }: { onDeleteAll: () => Promise<void> }) {
  const [status, setStatus] = useState<Status>(null);
  return (
    <Card>
      <Heading>Delete all data</Heading>
      <Body muted>
        Removes your profile, workouts, body weight log, program, custom exercises, settings and API key from this phone.
        Save a backup first if you might want them back. This can't be undone.
      </Body>
      <ConfirmButton
        label="Delete everything"
        confirmLabel="Tap again to delete everything"
        onConfirm={() => run(async () => (await onDeleteAll(), null), setStatus)}
      />
      <StatusText status={status} />
    </Card>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
});
