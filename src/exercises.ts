export type Equipment = 'barbell' | 'dumbbell' | 'machine' | 'bodyweight';
export type MuscleGroup = 'Chest' | 'Back' | 'Legs' | 'Shoulders' | 'Arms' | 'Core';

export const GROUPS: MuscleGroup[] = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core'];
export const EQUIPMENT: Equipment[] = ['barbell', 'dumbbell', 'machine', 'bodyweight'];

export interface Exercise {
  id: string;
  name: string;
  group: MuscleGroup;
  equipment: Equipment;
  /** Lower-body barbell lifts progress in bigger jumps. */
  bigJumps?: boolean;
  /** Made by the user in the app. */
  custom?: boolean;
}

export const EXERCISES: Exercise[] = [
  { id: 'bench', name: 'Bench Press', group: 'Chest', equipment: 'barbell' },
  { id: 'squat', name: 'Squat', group: 'Legs', equipment: 'barbell', bigJumps: true },
  { id: 'deadlift', name: 'Deadlift', group: 'Back', equipment: 'barbell', bigJumps: true },
  { id: 'incline-bench', name: 'Incline Bench Press', group: 'Chest', equipment: 'barbell' },
  { id: 'db-bench', name: 'Dumbbell Bench Press', group: 'Chest', equipment: 'dumbbell' },
  { id: 'incline-db-bench', name: 'Incline Dumbbell Press', group: 'Chest', equipment: 'dumbbell' },
  { id: 'chest-fly', name: 'Chest Fly', group: 'Chest', equipment: 'machine' },
  { id: 'push-up', name: 'Push-Up', group: 'Chest', equipment: 'bodyweight' },
  { id: 'dip', name: 'Dip', group: 'Chest', equipment: 'bodyweight' },
  { id: 'pull-up', name: 'Pull-Up', group: 'Back', equipment: 'bodyweight' },
  { id: 'lat-pulldown', name: 'Lat Pulldown', group: 'Back', equipment: 'machine' },
  { id: 'barbell-row', name: 'Barbell Row', group: 'Back', equipment: 'barbell' },
  { id: 'db-row', name: 'Dumbbell Row', group: 'Back', equipment: 'dumbbell' },
  { id: 'cable-row', name: 'Seated Cable Row', group: 'Back', equipment: 'machine' },
  { id: 'face-pull', name: 'Face Pull', group: 'Back', equipment: 'machine' },
  { id: 'front-squat', name: 'Front Squat', group: 'Legs', equipment: 'barbell', bigJumps: true },
  { id: 'rdl', name: 'Romanian Deadlift', group: 'Legs', equipment: 'barbell', bigJumps: true },
  { id: 'leg-press', name: 'Leg Press', group: 'Legs', equipment: 'machine', bigJumps: true },
  { id: 'lunge', name: 'Dumbbell Lunge', group: 'Legs', equipment: 'dumbbell' },
  { id: 'leg-extension', name: 'Leg Extension', group: 'Legs', equipment: 'machine' },
  { id: 'leg-curl', name: 'Leg Curl', group: 'Legs', equipment: 'machine' },
  { id: 'hip-thrust', name: 'Hip Thrust', group: 'Legs', equipment: 'barbell', bigJumps: true },
  { id: 'calf-raise', name: 'Calf Raise', group: 'Legs', equipment: 'machine' },
  { id: 'ohp', name: 'Overhead Press', group: 'Shoulders', equipment: 'barbell' },
  { id: 'db-shoulder-press', name: 'Dumbbell Shoulder Press', group: 'Shoulders', equipment: 'dumbbell' },
  { id: 'lateral-raise', name: 'Lateral Raise', group: 'Shoulders', equipment: 'dumbbell' },
  { id: 'rear-delt-fly', name: 'Rear Delt Fly', group: 'Shoulders', equipment: 'machine' },
  { id: 'barbell-curl', name: 'Barbell Curl', group: 'Arms', equipment: 'barbell' },
  { id: 'db-curl', name: 'Dumbbell Curl', group: 'Arms', equipment: 'dumbbell' },
  { id: 'hammer-curl', name: 'Hammer Curl', group: 'Arms', equipment: 'dumbbell' },
  { id: 'tricep-pushdown', name: 'Tricep Pushdown', group: 'Arms', equipment: 'machine' },
  { id: 'skull-crusher', name: 'Skull Crusher', group: 'Arms', equipment: 'barbell' },
  { id: 'hanging-leg-raise', name: 'Hanging Leg Raise', group: 'Core', equipment: 'bodyweight' },
  { id: 'cable-crunch', name: 'Cable Crunch', group: 'Core', equipment: 'machine' },
];

const builtIn = new Map(EXERCISES.map((e) => [e.id, e]));
let custom: Exercise[] = [];
let byId = new Map(builtIn);

/** Called whenever the user's own exercises are loaded or changed. */
export function setCustomExercises(list: Exercise[]): void {
  custom = list.filter((e) => !builtIn.has(e.id)).map((e) => ({ ...e, custom: true, bigJumps: undefined }));
  byId = new Map([...EXERCISES, ...custom].map((e) => [e.id, e]));
}

/** Built-in exercises first, then the user's own. */
export function allExercises(): Exercise[] {
  return [...EXERCISES, ...custom];
}

/** An exercise that has since been removed still shows in old workouts under this name. */
export function getExercise(id: string): Exercise {
  return byId.get(id) ?? { id, name: 'Removed exercise', group: 'Core', equipment: 'machine', custom: true };
}

export function isKnownExercise(id: string): boolean {
  return byId.has(id);
}

export function isBuiltInExercise(id: string): boolean {
  return builtIn.has(id);
}

/** Checks a custom exercise read from storage or a backup file. */
export function readCustomExercise(raw: any): Exercise | null {
  if (!raw || typeof raw.id !== 'string' || !raw.id.startsWith('custom-') || typeof raw.name !== 'string') return null;
  const name = raw.name.trim().slice(0, 40);
  if (!name || !GROUPS.includes(raw.group) || !EQUIPMENT.includes(raw.equipment)) return null;
  return { id: raw.id, name, group: raw.group, equipment: raw.equipment, custom: true };
}

/** Throws an Error with a message fit to show the user. */
export function makeCustomExercise(name: string, group: MuscleGroup, equipment: Equipment, now = Date.now()): Exercise {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (clean.length < 2) throw new Error('Give the exercise a name.');
  if (clean.length > 40) throw new Error('Keep the name under 40 characters.');
  if (allExercises().some((e) => e.name.toLowerCase() === clean.toLowerCase())) {
    throw new Error(`There is already an exercise called ${clean}.`);
  }
  const slug = clean.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'exercise';
  return { id: `custom-${slug}-${now.toString(36)}`, name: clean, group, equipment, custom: true };
}
