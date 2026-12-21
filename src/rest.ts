import { getExercise } from './exercises';
import { settings } from './settings';

/** Barbell lifts get the longer rest from Settings, everything else the shorter one. */
export function restSecondsFor(exerciseId: string): number {
  const { restBig, restOther } = settings();
  return getExercise(exerciseId).equipment === 'barbell' ? restBig : restOther;
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
