import { personFor } from './ai';
import { getExercise } from './exercises';
import type { PersonalRecord } from './gamify';
import { sessionsFor, suggestNext } from './progression';
import type { Standing } from './ranks';
import type { Profile, SetEntry, Workout, WorkoutRecap } from './types';
import { formatNumber, toUnit } from './units';

export const RECAP_SYSTEM_PROMPT = `You are a strength coach reviewing a workout that was just finished, inside a workout tracking app.

Write a short recap for the lifter. Be specific and use the numbers in the data: compare with the previous session of each exercise, name any personal records and rank change, and mention how hard they said it felt. Be honest but kind about missed reps. For next_time, use the app's suggestion for the next session; don't invent different weights.

headline: at most 8 words. points: 2 to 4, each one sentence. next_time: one sentence. Plain words, no emoji, no medical advice.`;

export const recapSchema = () => ({
  type: 'object',
  additionalProperties: false,
  required: ['headline', 'points', 'next_time'],
  properties: {
    headline: { type: 'string' },
    points: { type: 'array', items: { type: 'string' } },
    next_time: { type: 'string' },
  },
});

export function buildRecapPrompt(
  workout: Workout,
  profile: Profile,
  workouts: Workout[],
  before: Standing,
  after: Standing,
  records: PersonalRecord[],
): string {
  const { unit } = profile;
  const weight = (kg: number) => Number(formatNumber(toUnit(kg, unit)));
  const sets = (list: SetEntry[]) =>
    list.map((s) => ({ weight: weight(s.weightKg), reps: s.reps, ...(s.targetReps ? { target_reps: s.targetReps } : {}) }));
  const earlier = workouts.filter((w) => w.date < workout.date);

  const exercises = workout.exercises.map((e) => {
    const previous = sessionsFor(earlier, e.exerciseId).at(-1);
    const next = suggestNext(workouts.filter((w) => w.date <= workout.date), e.exerciseId, unit);
    return {
      exercise: getExercise(e.exerciseId).name,
      working_sets: sets(e.sets.filter((s) => s.done && !s.warmup)),
      warmup_sets: e.sets.filter((s) => s.warmup).length,
      ...(e.effort ? { felt: e.effort } : {}),
      previous_session: previous ? { date: previous.date.slice(0, 10), sets: sets(previous.sets) } : null,
      app_suggestion_next_time: next && { weight: weight(next.weightKg), reps: next.reps, sets: next.sets },
    };
  });

  const rank = (s: Standing) => (s.overall ? `${s.overall.rank.label} (${s.overall.rank.rp} RP)` : 'unranked');
  const data = {
    date: workout.date.slice(0, 10),
    unit,
    person: personFor(profile),
    title: workout.title,
    exercises,
    personal_records: records.map((r) => ({
      exercise: getExercise(r.exerciseId).name,
      kind: r.kind === 'weight' ? 'heaviest weight' : r.kind === 'e1rm' ? 'best estimated max' : 'most reps',
      now: r.kind === 'reps' ? r.value : weight(r.value),
      before: r.kind === 'reps' ? r.previous : weight(r.previous),
    })),
    rank_before: rank(before),
    rank_after: rank(after),
  };
  return JSON.stringify(data);
}

interface AiRecap {
  headline: string;
  points: string[];
  next_time: string;
}

export function applyRecap(raw: AiRecap): WorkoutRecap {
  const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const points = (Array.isArray(raw?.points) ? raw.points : []).map((p) => clean(p, 300)).filter(Boolean).slice(0, 4);
  const headline = clean(raw?.headline, 80);
  if (!headline || !points.length) throw new Error('The AI sent back an empty recap. Try again.');
  return { headline, points, nextTime: clean(raw?.next_time, 300) };
}

/** Checks a recap read from storage or a backup. */
export function readRecap(raw: any): WorkoutRecap | null {
  try {
    return raw && typeof raw === 'object' ? applyRecap({ headline: raw.headline, points: raw.points, next_time: raw.nextTime }) : null;
  } catch {
    return null;
  }
}
