import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Profile, Sex, Unit } from '../types';
import { Body, Button, Card, Chip, ErrorText, NumberField, Title } from '../ui';
import { fromUnit, toUnit } from '../units';
import { run, type Status, StatusText } from './SettingsScreen';

const CM_PER_INCH = 2.54;

export function ProfileScreen({ profile, onSave, onRestore, onOpenSettings }: {
  /** Null on first launch. */
  profile: Profile | null;
  onSave: (profile: Profile) => void;
  /** Resolves to a message for the user, or null if they cancelled. */
  onRestore: () => Promise<string | null>;
  onOpenSettings: () => void;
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
      <View style={styles.titleRow}>
        <View style={{ flex: 1 }}>
          <Title>{profile ? 'Profile' : 'Set up your profile'}</Title>
        </View>
        {profile && <Chip label="⚙ Settings" onPress={onOpenSettings} />}
      </View>
      <Card>
        <Body muted>Your rank compares your lifts with other lifters of your size, sex and age.</Body>
        <View style={styles.row}>
          <Chip label="Male" selected={sex === 'male'} onPress={() => setSex('male')} />
          <Chip label="Female" selected={sex === 'female'} onPress={() => setSex('female')} />
        </View>
        {/* After setup, units live in Settings. */}
        {!profile && (
          <View style={styles.row}>
            <Chip label="lb, ft" selected={unit === 'lb'} onPress={() => setUnit('lb')} />
            <Chip label="kg, cm" selected={unit === 'kg'} onPress={() => setUnit('kg')} />
          </View>
        )}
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
      {profile ? (
        <Body muted>Units, rest timer, plates, AI, backups and more are in Settings.</Body>
      ) : (
        <RestoreOnSetup onRestore={onRestore} />
      )}
    </>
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
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  number: { width: 72, textAlign: 'center' },
});
