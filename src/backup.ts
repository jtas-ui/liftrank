import { type Exercise, isBuiltInExercise, readCustomExercise } from './exercises';
import { type Program, readProgram } from './program';
import { readSettings, type Settings } from './settings';
import { readRecap } from './recap';
import type { BodyweightEntry, Effort, LoggedExercise, Profile, SetEntry, Workout } from './types';

const APP = 'LiftRank';
const VERSION = 1;
const EFFORTS: Effort[] = ['easy', 'good', 'hard', 'max'];

export interface BackupData {
  profile: Profile;
  workouts: Workout[];
  bodyweights: BodyweightEntry[];
  customExercises: Exercise[];
  program: Program | null;
  settings?: Settings;
}

/** The API key is deliberately left out: a backup file can end up anywhere. */
export function makeBackup(data: BackupData, now = new Date()): string {
  const customExercises = data.customExercises.map(({ id, name, group, equipment }) => ({ id, name, group, equipment }));
  return JSON.stringify({ app: APP, version: VERSION, exportedAt: now.toISOString(), ...data, customExercises });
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
    ...(raw.warmup === true ? { warmup: true } : {}),
  };
}

function readExercise(raw: any, known: (id: string) => boolean): LoggedExercise | null {
  // An exercise this version of the app does not know would show up as "Removed exercise", so it is skipped.
  if (!raw || typeof raw.exerciseId !== 'string' || !known(raw.exerciseId) || !Array.isArray(raw.sets)) return null;
  const sets = raw.sets.map(readSet).filter((s: SetEntry | null): s is SetEntry => s !== null);
  if (!sets.length) return null;
  return {
    exerciseId: raw.exerciseId,
    sets,
    ...(typeof raw.note === 'string' ? { note: raw.note } : {}),
    ...(EFFORTS.includes(raw.effort) ? { effort: raw.effort } : {}),
  };
}

function readWorkout(raw: any, known: (id: string) => boolean): Workout | null {
  if (!raw || typeof raw.id !== 'string' || !isDate(raw.date) || !Array.isArray(raw.exercises)) return null;
  const exercises = raw.exercises
    .map((e: any) => readExercise(e, known))
    .filter((e: LoggedExercise | null): e is LoggedExercise => e !== null);
  if (!exercises.length) return null;
  const recap = readRecap(raw.recap);
  return {
    id: raw.id,
    date: raw.date,
    title: typeof raw.title === 'string' ? raw.title : 'Workout',
    exercises,
    ...(recap ? { recap } : {}),
  };
}

function readProfile(raw: any): Profile | null {
  if (!raw || (raw.sex !== 'male' && raw.sex !== 'female') || (raw.unit !== 'lb' && raw.unit !== 'kg')) return null;
  if (!isNumber(raw.age) || !isNumber(raw.heightCm) || !isNumber(raw.weightKg)) return null;
  return { sex: raw.sex, unit: raw.unit, age: raw.age, heightCm: raw.heightCm, weightKg: raw.weightKg };
}

/** Custom exercises from storage or a backup, with damaged entries and repeated ids dropped. */
export function readCustomExercises(raw: unknown): Exercise[] {
  const list = (Array.isArray(raw) ? raw : []).map(readCustomExercise).filter((e): e is Exercise => e !== null);
  return list.filter((e, i) => list.findIndex((other) => other.id === e.id) === i);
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
  const customExercises = readCustomExercises(raw.customExercises);
  const customIds = new Set(customExercises.map((e) => e.id));
  // Only what this file itself defines counts, not custom exercises already on this phone.
  const known = (id: string) => isBuiltInExercise(id) || customIds.has(id);
  const rawWorkouts: unknown[] = Array.isArray(raw.workouts) ? raw.workouts : [];
  const workouts = rawWorkouts.map((w) => readWorkout(w, known)).filter((w): w is Workout => w !== null);
  const bodyweights: BodyweightEntry[] = (Array.isArray(raw.bodyweights) ? raw.bodyweights : [])
    .filter((e: any) => e && isDate(e.date) && isNumber(e.weightKg))
    .map((e: any) => ({ date: e.date, weightKg: e.weightKg }));
  const program = readProgram(raw.program);
  // Older backups have no settings; restoring one keeps the defaults.
  const settings = readSettings(raw.settings);
  return { profile, workouts, bodyweights, customExercises, program, settings, skipped: rawWorkouts.length - workouts.length };
}
