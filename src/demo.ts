import { getExercise } from './exercises';
import type { LoggedExercise, Profile, Workout } from './types';
import { roundToPlates } from './units';

/** Sample workouts are marked by their id so they can be removed without touching real ones. */
const DEMO_PREFIX = 'demo-';

export const isDemoWorkout = (w: Workout) => w.id.startsWith(DEMO_PREFIX);

interface Plan {
  exerciseId: string;
  /** Working weight at the end of the six weeks, as a multiple of bodyweight. */
  male: number;
  female: number;
  sets: number;
  reps: number;
}

const UPPER: Plan[] = [
  { exerciseId: 'bench', male: 1.0, female: 0.55, sets: 3, reps: 5 },
  { exerciseId: 'ohp', male: 0.6, female: 0.35, sets: 3, reps: 8 },
  { exerciseId: 'barbell-row', male: 0.85, female: 0.5, sets: 3, reps: 8 },
  { exerciseId: 'lat-pulldown', male: 0.75, female: 0.5, sets: 3, reps: 10 },
  { exerciseId: 'pull-up', male: 0, female: 0, sets: 3, reps: 8 },
];

const LOWER: Plan[] = [
  { exerciseId: 'squat', male: 1.3, female: 0.9, sets: 3, reps: 5 },
  { exerciseId: 'deadlift', male: 1.6, female: 1.1, sets: 1, reps: 5 },
  { exerciseId: 'leg-press', male: 2.0, female: 1.4, sets: 3, reps: 10 },
  { exerciseId: 'leg-curl', male: 0.45, female: 0.3, sets: 3, reps: 12 },
];

const SESSIONS = 14;
const DAYS_BETWEEN = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
/** The first session uses 85% of the final weight, so the graphs climb. */
const START_FRACTION = 0.85;

function logged(plan: Plan, profile: Profile, progress: number, missedLastSet: boolean): LoggedExercise {
  const weightKg = plan[profile.sex] * profile.weightKg * (START_FRACTION + (1 - START_FRACTION) * progress);
  const isBodyweight = getExercise(plan.exerciseId).equipment === 'bodyweight';
  // Bodyweight moves progress by adding reps instead of weight.
  const reps = isBodyweight ? plan.reps + Math.floor(progress * 4) : plan.reps;
  return {
    exerciseId: plan.exerciseId,
    sets: Array.from({ length: plan.sets }, (_, i) => ({
      weightKg: isBodyweight ? 0 : roundToPlates(weightKg, profile.unit),
      reps: missedLastSet && i === plan.sets - 1 ? reps - 2 : reps,
      targetReps: reps,
      done: true,
    })),
  };
}

/** Six weeks of alternating upper and lower days, scaled to the lifter's size, ending yesterday. */
export function makeDemoWorkouts(profile: Profile, now = Date.now()): Workout[] {
  return Array.from({ length: SESSIONS }, (_, i) => {
    const upper = i % 2 === 0;
    const progress = i / (SESSIONS - 1);
    const date = new Date(now - (SESSIONS - i) * DAYS_BETWEEN * DAY_MS).toISOString();
    return {
      id: `${DEMO_PREFIX}${i}`,
      date,
      title: upper ? 'Upper body (sample)' : 'Lower body (sample)',
      // One missed set mid-way shows how a miss changes the next suggestion.
      exercises: (upper ? UPPER : LOWER).map((plan) =>
        logged(plan, profile, progress, i === 6 && plan.exerciseId === 'bench'),
      ),
    };
  });
}
