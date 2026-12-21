import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { readCustomExercises } from './backup';
import type { Exercise } from './exercises';
import { type Program, readProgram } from './program';
import { readSettings, type Settings } from './settings';
import type { BodyweightEntry, Profile, Workout } from './types';

const KEYS = {
  profile: 'liftrank.profile',
  workouts: 'liftrank.workouts',
  draft: 'liftrank.draft',
  bodyweights: 'liftrank.bodyweights',
  customExercises: 'liftrank.customExercises',
  program: 'liftrank.program',
  settings: 'liftrank.settings',
} as const;

const API_KEY_NAME = 'liftrank.anthropic-api-key';

export interface Draft {
  workout: Workout;
  summary?: string;
  /** Set when the workout is a session of the current program. */
  programSession?: string;
}

async function read<T>(key: string): Promise<T | null> {
  const raw = await AsyncStorage.getItem(key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    // Keep the damaged text so the next save does not destroy the only copy.
    await AsyncStorage.setItem(`${key}.damaged`, raw);
    return null;
  }
}

async function write(key: string, value: unknown): Promise<void> {
  if (value === null) await AsyncStorage.removeItem(key);
  else await AsyncStorage.setItem(key, JSON.stringify(value));
}

export async function loadAll() {
  const [profile, workouts, draft, bodyweights, customExercises, program, settings] = await Promise.all([
    read<Profile>(KEYS.profile),
    read<Workout[]>(KEYS.workouts),
    read<Draft>(KEYS.draft),
    read<BodyweightEntry[]>(KEYS.bodyweights),
    read<unknown>(KEYS.customExercises),
    read<unknown>(KEYS.program),
    read<unknown>(KEYS.settings),
  ]);
  return {
    profile,
    workouts: workouts ?? [],
    draft,
    bodyweights: bodyweights ?? [],
    customExercises: readCustomExercises(customExercises),
    program: readProgram(program),
    settings: readSettings(settings),
  };
}

export const saveSettings = (settings: Settings) => write(KEYS.settings, settings);

/** Removes everything the app keeps on the phone, the API key included. */
export async function deleteEverything(): Promise<void> {
  await AsyncStorage.multiRemove(Object.values(KEYS));
  await saveApiKey(null);
}

export const saveProgram = (program: Program | null) => write(KEYS.program, program);

export const saveCustomExercises = (list: Exercise[]) =>
  write(KEYS.customExercises, list.map(({ id, name, group, equipment }) => ({ id, name, group, equipment })));

export const saveProfile = (profile: Profile) => write(KEYS.profile, profile);
export const saveWorkouts = (workouts: Workout[]) => write(KEYS.workouts, workouts);
export const saveDraft = (draft: Draft | null) => write(KEYS.draft, draft);
export const saveBodyweights = (entries: BodyweightEntry[]) => write(KEYS.bodyweights, entries);

// The key lives in the iPhone keychain. The browser preview has no safe place for it, so there it
// is only held in memory.
let webApiKey: string | null = null;

export async function loadApiKey(): Promise<string | null> {
  if (Platform.OS === 'web') return webApiKey;
  return SecureStore.getItemAsync(API_KEY_NAME);
}

export async function saveApiKey(key: string | null): Promise<void> {
  if (Platform.OS === 'web') webApiKey = key;
  else if (key) await SecureStore.setItemAsync(API_KEY_NAME, key);
  else await SecureStore.deleteItemAsync(API_KEY_NAME);
}
