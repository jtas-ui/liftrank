import { isKnownExercise } from './exercises';
import type { BodyweightEntry, LoggedExercise, Profile, SetEntry, Workout } from './types';

const APP = 'LiftRank';
const VERSION = 1;

export interface BackupData {
  profile: Profile;
  workouts: Workout[];
  bodyweights: BodyweightEntry[];
}

/** The API key is deliberately left out: a backup file can end up anywhere. */
export function makeBackup(data: BackupData, now = new Date()): string {
  return JSON.stringify({ app: APP, version: VERSION, exportedAt: now.toISOString(), ...data });
}

export function backupFileName(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `LiftRank-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isDate = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(new Date(v).getTime());

function readSet(raw: any): SetEntry | null {
  if (!raw || !isNumber(raw.weightKg) || !isNumber(raw.reps)) return null;
  return {
    weightKg: raw.weightKg,
    reps: Math.round(raw.reps),
    ...(isNumber(raw.targetReps) ? { targetReps: Math.round(raw.targetReps) } : {}),
    done: raw.done === true,
  };
}

function readExercise(raw: any): LoggedExercise | null {
  // An exercise this version of the app does not know would crash the screens, so it is skipped.
  if (!raw || typeof raw.exerciseId !== 'string' || !isKnownExercise(raw.exerciseId) || !Array.isArray(raw.sets)) {
    return null;
  }
  const sets = raw.sets.map(readSet).filter((s: SetEntry | null): s is SetEntry => s !== null);
  return sets.length ? { exerciseId: raw.exerciseId, sets, ...(typeof raw.note === 'string' ? { note: raw.note } : {}) } : null;
}

function readWorkout(raw: any): Workout | null {
  if (!raw || typeof raw.id !== 'string' || !isDate(raw.date) || !Array.isArray(raw.exercises)) return null;
  const exercises = raw.exercises.map(readExercise).filter((e: LoggedExercise | null): e is LoggedExercise => e !== null);
  return exercises.length
    ? { id: raw.id, date: raw.date, title: typeof raw.title === 'string' ? raw.title : 'Workout', exercises }
    : null;
}

function readProfile(raw: any): Profile | null {
  if (!raw || (raw.sex !== 'male' && raw.sex !== 'female') || (raw.unit !== 'lb' && raw.unit !== 'kg')) return null;
  if (!isNumber(raw.age) || !isNumber(raw.heightCm) || !isNumber(raw.weightKg)) return null;
  return { sex: raw.sex, unit: raw.unit, age: raw.age, heightCm: raw.heightCm, weightKg: raw.weightKg };
}

export interface RestoreResult extends BackupData {
  /** Workouts in the file that could not be read. */
  skipped: number;
}

/** Throws an Error with a message fit to show the user. */
export function readBackup(text: string): RestoreResult {
  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('That file is not a LiftRank backup.');
  }
  if (!raw || raw.app !== APP) throw new Error('That file is not a LiftRank backup.');
  if (typeof raw.version !== 'number' || raw.version > VERSION) {
    throw new Error('This backup was made by a newer version of LiftRank. Update the app first.');
  }
  const profile = readProfile(raw.profile);
  if (!profile) throw new Error('The profile in this backup is damaged.');
  const rawWorkouts: unknown[] = Array.isArray(raw.workouts) ? raw.workouts : [];
  const workouts = rawWorkouts.map(readWorkout).filter((w): w is Workout => w !== null);
  const bodyweights: BodyweightEntry[] = (Array.isArray(raw.bodyweights) ? raw.bodyweights : [])
    .filter((e: any) => e && isDate(e.date) && isNumber(e.weightKg))
    .map((e: any) => ({ date: e.date, weightKg: e.weightKg }));
  return { profile, workouts, bodyweights, skipped: rawWorkouts.length - workouts.length };
}
