export type Equipment = 'barbell' | 'dumbbell' | 'machine' | 'bodyweight';

export interface Exercise {
  id: string;
  name: string;
  group: 'Chest' | 'Back' | 'Legs' | 'Shoulders' | 'Arms' | 'Core';
  equipment: Equipment;
  /** Lower-body barbell lifts progress in bigger jumps. */
  bigJumps?: boolean;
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

const byId = new Map(EXERCISES.map((e) => [e.id, e]));

export function getExercise(id: string): Exercise {
  const found = byId.get(id);
  if (!found) throw new Error(`Unknown exercise: ${id}`);
  return found;
}

export function isKnownExercise(id: string): boolean {
  return byId.has(id);
}
