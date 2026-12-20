import type { Exercise } from './exercises';
import { BAR } from './plates';
import type { SetEntry, Unit } from './types';
import { fromUnit, plateStep, roundToPlates } from './units';

const BARBELL_RAMP: [share: number, reps: number][] = [[0.4, 5], [0.6, 3], [0.8, 2]];
const OTHER_RAMP: [share: number, reps: number][] = [[0.5, 8], [0.75, 4]];

/**
 * Lighter sets that build up to the first working weight. A barbell lift starts with the empty
 * bar. Every warm-up stays well under the working weight, so it can never count as a working set.
 */
export function warmupSets(workingKg: number, exercise: Exercise, unit: Unit): SetEntry[] {
  if (exercise.equipment === 'bodyweight' || workingKg <= 0) return [];
  const step = fromUnit(plateStep(unit), unit);
  const bar = exercise.equipment === 'barbell' ? fromUnit(BAR[unit], unit) : 0;
  if (workingKg < bar + 4 * step) return [];

  const sets: SetEntry[] = bar ? [{ weightKg: bar, reps: 10, done: false, warmup: true }] : [];
  for (const [share, reps] of exercise.equipment === 'barbell' ? BARBELL_RAMP : OTHER_RAMP) {
    const weightKg = roundToPlates(workingKg * share, unit, 'down');
    const last = sets[sets.length - 1]?.weightKg ?? 0;
    if (weightKg <= last + step / 2 || weightKg > workingKg * 0.9) continue;
    sets.push({ weightKg, reps, done: false, warmup: true });
  }
  return sets;
}
