import { getExercise } from './exercises';
import { bestOneRepMax, estimateOneRepMax, weightForReps } from './ranks';
import type { LoggedExercise, SetEntry, Unit, Workout } from './types';
import { fromUnit, progressionStep, roundToPlates } from './units';

export interface Session {
  date: string;
  sets: SetEntry[];
}

/** Completed sets of one exercise, oldest session first. */
export function sessionsFor(workouts: Workout[], exerciseId: string): Session[] {
  return workouts
    .map((w) => ({
      date: w.date,
      sets: w.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets.filter((s) => s.done)),
    }))
    .filter((s) => s.sets.length > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export interface Suggestion {
  weightKg: number;
  reps: number;
  sets: number;
  reason: string;
}

const DEFAULT_REPS = 8;
const DEFAULT_SETS = 3;
const MAX_REPS_BEFORE_ADDING_WEIGHT = 12;

function topWeight(session: Session): number {
  return Math.max(...session.sets.map((s) => s.weightKg));
}

/** Sets at (or within 1% of) the heaviest weight; lighter ones are treated as warm-ups. */
function workingSets(session: Session): SetEntry[] {
  const top = topWeight(session);
  return session.sets.filter((s) => s.weightKg >= top * 0.99);
}

function missedTarget(session: Session): boolean {
  return workingSets(session).some((s) => s.targetReps !== undefined && s.reps < s.targetReps);
}

/**
 * What to do next time, from what actually happened last time:
 *  - hit every target rep   -> add weight
 *  - missed some reps       -> repeat the weight
 *  - missed twice in a row  -> drop about 10% and build back up
 */
export function suggestNext(workouts: Workout[], exerciseId: string, unit: Unit): Suggestion | null {
  const sessions = sessionsFor(workouts, exerciseId);
  const last = sessions[sessions.length - 1];
  if (!last) return null;

  const working = workingSets(last);
  const sets = Math.min(6, Math.max(1, working.length));
  const weight = topWeight(last);
  const lowestReps = Math.min(...working.map((s) => s.reps));
  const target = working[0].targetReps ?? lowestReps;

  if (weight === 0) {
    return missedTarget(last)
      ? { weightKg: 0, reps: target, sets, reason: 'Missed a few reps last time, so match the same target.' }
      : { weightKg: 0, reps: lowestReps + 1, sets, reason: 'Hit every rep last time, so go for one more.' };
  }

  if (missedTarget(last)) {
    const previous = sessions[sessions.length - 2];
    const stuck = previous && missedTarget(previous) && Math.abs(topWeight(previous) - weight) < weight * 0.02;
    if (stuck) {
      return {
        weightKg: roundToPlates(weight * 0.9, unit, 'down'),
        reps: target,
        sets,
        reason: 'Missed reps twice at this weight. Drop 10% and build back up.',
      };
    }
    return { weightKg: weight, reps: target, sets, reason: 'Missed a few reps last time, so repeat this weight.' };
  }

  const exercise = getExercise(exerciseId);
  const step = fromUnit(progressionStep(exercise, unit), unit);
  // On light lifts a full plate jump is too big, so earn it with extra reps first.
  if (step > weight * 0.1 && lowestReps < MAX_REPS_BEFORE_ADDING_WEIGHT) {
    return { weightKg: weight, reps: lowestReps + 1, sets, reason: 'Add a rep before the next weight jump.' };
  }
  return {
    weightKg: roundToPlates(weight + step, unit),
    reps: target,
    sets,
    reason: 'Hit every rep last time, so add weight.',
  };
}

/**
 * The most weight a plan may ask for: at most 2.5% (or one normal step) above what the lifter's
 * own history says they can do for that many reps. Null when there is no history to judge by.
 */
export function weightCeiling(workouts: Workout[], exerciseId: string, reps: number, unit: Unit): number | null {
  const best = bestOneRepMax(workouts, exerciseId);
  if (best === 0) return null;
  const capacity = weightForReps(best, reps);
  const step = fromUnit(progressionStep(getExercise(exerciseId), unit), unit);
  const ceiling = roundToPlates(capacity + Math.min(step, Math.max(capacity * 0.025, step / 2)), unit, 'down');
  // On very light lifts one plate is a big percentage, so the app's own next step is always allowed.
  const next = suggestNext(workouts, exerciseId, unit);
  return next && reps <= next.reps ? Math.max(ceiling, next.weightKg) : ceiling;
}

/** Build editable sets from the automatic suggestion. */
export function plannedExercise(workouts: Workout[], exerciseId: string, unit: Unit): LoggedExercise {
  const next = suggestNext(workouts, exerciseId, unit);
  const reps = next?.reps ?? DEFAULT_REPS;
  return {
    exerciseId,
    note: next?.reason ?? 'First time: pick a weight that leaves about 3 reps in the tank.',
    sets: Array.from({ length: next?.sets ?? DEFAULT_SETS }, () => ({
      weightKg: next?.weightKg ?? 0,
      reps,
      // Without history there is no real target, so falling short of the default is not a miss.
      targetReps: next ? reps : undefined,
      done: false,
    })),
  };
}

export interface ProgressPoint {
  date: string;
  topWeightKg: number;
  totalReps: number;
  oneRepMaxKg: number;
}

export function progressFor(workouts: Workout[], exerciseId: string): ProgressPoint[] {
  return sessionsFor(workouts, exerciseId).map((session) => ({
    date: session.date,
    topWeightKg: topWeight(session),
    totalReps: session.sets.reduce((sum, s) => sum + s.reps, 0),
    oneRepMaxKg: Math.max(...session.sets.map((s) => estimateOneRepMax(s.weightKg, s.reps))),
  }));
}
