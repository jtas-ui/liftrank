import { getExercise } from './exercises';

/** Heavy compound lifts get longer rest than smaller exercises. */
export function restSecondsFor(exerciseId: string): number {
  const exercise = getExercise(exerciseId);
  if (exercise.bigJumps) return 180;
  if (exercise.equipment === 'barbell') return 150;
  return 90;
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
