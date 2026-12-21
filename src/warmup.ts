import { type Exercise, getExercise } from './exercises';
import { barWeight } from './plates';
import type { LoggedExercise, SetEntry, Unit } from './types';
import { fromUnit, plateStep, roundToPlates } from './units';

const BARBELL_RAMP: [share: number, reps: number][] = [[0.4, 5], [0.6, 3], [0.8, 2]];
const OTHER_RAMP: [share: number, reps: number][] = [[0.5, 8], [0.75, 4]];

/**
 * Lighter sets that build up to the first working weight. A barbell lift starts with the empty
 * bar. Every warm-up stays well under the working weight, so it can never count as a working set.
 * A light working weight gets one easy set; none when there is no weight to ramp up to.
 */
export function warmupSets(workingKg: number, exercise: Exercise, unit: Unit): SetEntry[] {
  if (exercise.equipment === 'bodyweight' || workingKg <= 0) return [];
  const step = fromUnit(plateStep(unit), unit);
  const bar = exercise.equipment === 'barbell' ? fromUnit(barWeight(unit), unit) : 0;

  const sets: SetEntry[] = bar ? [{ weightKg: bar, reps: 10, done: false, warmup: true }] : [];
  if (workingKg >= bar + 4 * step) {
    for (const [share, reps] of exercise.equipment === 'barbell' ? BARBELL_RAMP : OTHER_RAMP) {
      const weightKg = roundToPlates(workingKg * share, unit, 'down');
      const last = sets[sets.length - 1]?.weightKg ?? 0;
      if (weightKg <= last + step / 2 || weightKg > workingKg * 0.9) continue;
      sets.push({ weightKg, reps, done: false, warmup: true });
    }
  }
  if (sets.length && sets[0].weightKg < workingKg - step / 2) return sets;
  // Nothing on a barbell is lighter than the empty bar.
  if (bar) return [];

  // Too light for a ramp: one easy set at about half the weight.
  const easy = roundToPlates(workingKg * 0.5, unit, 'down');
  return easy > 0 && easy < workingKg - step / 2 ? [{ weightKg: easy, reps: 10, done: false, warmup: true }] : [];
}

/** Puts warm-ups before the first barbell lift that has a weight, for the auto warm-up setting. */
export function withAutoWarmups(exercises: LoggedExercise[], unit: Unit): LoggedExercise[] {
  const index = exercises.findIndex(
    (e) => getExercise(e.exerciseId).equipment === 'barbell' && e.sets.some((s) => s.weightKg > 0),
  );
  if (index < 0) return exercises;
  const target = exercises[index];
  if (target.sets.some((s) => s.warmup)) return exercises;
  const heaviest = Math.max(...target.sets.map((s) => s.weightKg));
  const warmups = warmupSets(heaviest, getExercise(target.exerciseId), unit);
  return exercises.map((e, i) => (i === index ? { ...e, sets: [...warmups, ...e.sets] } : e));
}
