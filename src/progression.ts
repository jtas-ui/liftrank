import { getExercise } from './exercises';
import { bestOneRepMax, estimateOneRepMax, weightForReps } from './ranks';
import type { Effort, LoggedExercise, SetEntry, Unit, Workout } from './types';
import { fromUnit, progressionStep, roundToPlates } from './units';

export interface Session {
  date: string;
  sets: SetEntry[];
  effort?: Effort;
}

/** Completed working sets of one exercise (warm-ups left out), oldest session first. */
export function sessionsFor(workouts: Workout[], exerciseId: string): Session[] {
  return workouts
    .map((w) => {
      const logged = w.exercises.filter((e) => e.exerciseId === exerciseId);
      const effort = [...logged].reverse().find((e) => e.effort)?.effort;
      return {
        date: w.date,
        sets: logged.flatMap((e) => e.sets.filter((s) => s.done && !s.warmup)),
        ...(effort ? { effort } : {}),
      };
    })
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
 * Hitting every rep but rating it hard means staying put once; a second hard session at the same
 * weight shows it has settled in, so the weight goes up after all. All-out ("max") always stays.
 */
function holdAfterHardSession(sessions: Session[], weight: number): boolean {
  const last = sessions[sessions.length - 1];
  if (last.effort === 'max') return true;
  if (last.effort !== 'hard') return false;
  const previous = sessions[sessions.length - 2];
  const hardBefore =
    previous && previous.effort === 'hard' && !missedTarget(previous) && Math.abs(topWeight(previous) - weight) < weight * 0.02 + 0.01;
  return !hardBefore;
}

/**
 * What to do next time, from what actually happened last time:
 *  - hit every target rep   -> add weight (twice the step if it felt easy, none if it was a grind)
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
  const hold = !missedTarget(last) && holdAfterHardSession(sessions, weight);
  const easy = last.effort === 'easy';

  if (weight === 0) {
    if (missedTarget(last)) {
      return { weightKg: 0, reps: target, sets, reason: 'Missed a few reps last time, so match the same target.' };
    }
    if (hold) return { weightKg: 0, reps: lowestReps, sets, reason: 'That was hard last time, so match it before adding reps.' };
    return easy
      ? { weightKg: 0, reps: lowestReps + 2, sets, reason: 'Felt easy last time, so go for two more.' }
      : { weightKg: 0, reps: lowestReps + 1, sets, reason: 'Hit every rep last time, so go for one more.' };
  }

  if (hold) {
    return {
      weightKg: weight,
      reps: target,
      sets,
      reason:
        last.effort === 'max'
          ? 'Hit every rep, but it took everything. Repeat this weight.'
          : 'Hit every rep, but it was hard. Repeat it once before adding weight.',
    };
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
    const add = easy ? Math.min(2, MAX_REPS_BEFORE_ADDING_WEIGHT - lowestReps) : 1;
    return {
      weightKg: weight,
      reps: lowestReps + add,
      sets,
      reason: easy ? 'Felt easy, so add two reps before the next weight jump.' : 'Add a rep before the next weight jump.',
    };
  }
  return {
    weightKg: roundToPlates(weight + step * (easy ? 2 : 1), unit),
    reps: target,
    sets,
    reason: easy ? 'Felt easy last time, so take a bigger jump.' : 'Hit every rep last time, so add weight.',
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
