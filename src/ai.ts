import { allExercises, getExercise, isKnownExercise } from './exercises';
import { sessionsFor, suggestNext, weightCeiling } from './progression';
import { bestOneRepMax } from './ranks';
import type { Effort, LoggedExercise, Profile, Workout } from './types';

const EFFORT_WORDS: Record<Effort, string> = {
  easy: 'easy',
  good: 'about right',
  hard: 'hard',
  max: 'all-out, nothing left',
};
import { formatNumber, fromUnit, roundToPlates, toUnit } from './units';

// The official Anthropic SDK does not support React Native, so this calls the HTTP API directly.
const API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2026-10-21';
const MODEL = 'claude-opus-5-5';
const TIMEOUT_MS = 120_000;

const RECENT_SESSIONS_PER_EXERCISE = 4;

const SYSTEM_PROMPT = `You are a strength coach writing one workout for one person inside a workout tracking app.

Follow the person's request for focus, length and equipment. Choose exercises only from the allowed list. Order them with the hardest compound lifts first.

Their training history and the app's automatic next-step suggestion for each lift are included. Use them:
- Stay close to the suggestion for a lift unless the request calls for something different, such as a lighter day or a different rep range.
- Some sessions say how the lifter felt. Treat "hard" or "all-out" as a reason not to add weight to that lift yet, and "easy" as room to push a little.
- Take recent fatigue into account: if a muscle group was trained hard in the last two days, go lighter on it or train something else.
- Use weight 0 for bodyweight exercises, and for any lift that has no history.

Give weights in the unit stated in the message. Keep each exercise note to one short sentence. If the request mentions pain or an injury, avoid loading that area and say in the summary that they should get it checked.`;

/** Built per request, so exercises the user made themselves are allowed too. */
const schema = () => ({
  type: 'object',
  additionalProperties: false,
  required: ['title', 'summary', 'exercises'],
  properties: {
    title: { type: 'string', description: 'Short workout name, at most 5 words' },
    summary: { type: 'string', description: 'One or two sentences on why this workout fits' },
    exercises: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['exercise_id', 'sets', 'reps', 'weight', 'note'],
        properties: {
          exercise_id: { type: 'string', enum: allExercises().map((e) => e.id) },
          sets: { type: 'integer', description: 'Working sets, 1 to 6' },
          reps: { type: 'integer', description: 'Reps per set, 1 to 30' },
          weight: { type: 'number', description: 'Weight per set in the stated unit' },
          note: { type: 'string' },
        },
      },
    },
  },
});

interface AiPlan {
  title: string;
  summary: string;
  exercises: { exercise_id: string; sets: number; reps: number; weight: number; note: string }[];
}

export interface PlannedWorkout {
  title: string;
  summary: string;
  exercises: LoggedExercise[];
}

export function buildPrompt(request: string, profile: Profile, workouts: Workout[], now = new Date()): string {
  const { unit } = profile;
  const history = allExercises().flatMap((exercise) => {
    const sessions = sessionsFor(workouts, exercise.id).slice(-RECENT_SESSIONS_PER_EXERCISE);
    if (!sessions.length) return [];
    const next = suggestNext(workouts, exercise.id, unit);
    const best = bestOneRepMax(workouts, exercise.id);
    return [
      {
        exercise_id: exercise.id,
        recent_sessions: sessions.map((s) => ({
          date: s.date.slice(0, 10),
          sets: s.sets.map((set) => ({
            weight: Number(formatNumber(toUnit(set.weightKg, unit))),
            reps: set.reps,
            ...(set.targetReps === undefined ? {} : { target_reps: set.targetReps }),
          })),
          ...(s.effort ? { felt: EFFORT_WORDS[s.effort] } : {}),
        })),
        estimated_one_rep_max: best ? Number(formatNumber(toUnit(best, unit))) : null,
        app_suggestion: next && {
          weight: Number(formatNumber(toUnit(next.weightKg, unit))),
          reps: next.reps,
          sets: next.sets,
          reason: next.reason,
        },
      },
    ];
  });

  const data = {
    today: now.toISOString().slice(0, 10),
    unit,
    person: personFor(profile),
    allowed_exercises: allowedExercises(),
    history,
  };
  return `${JSON.stringify(data)}\n\nMy request: ${request.trim()}`;
}

const clampInt = (value: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(value)));

/**
 * Turns the model's answer into a workout. The app, not the model, has the last word on weight:
 * nothing goes above what the lifter's own history supports, and lifts with no history start blank.
 */
export function applyPlan(plan: AiPlan, profile: Profile, workouts: Workout[]): PlannedWorkout {
  const { unit } = profile;
  const exercises = plan.exercises
    .filter((e) => isKnownExercise(e.exercise_id))
    .map((e): LoggedExercise => {
      const reps = clampInt(e.reps, 1, 30);
      const ceiling = weightCeiling(workouts, e.exercise_id, reps, unit);
      const asked = Math.max(0, roundToPlates(fromUnit(e.weight, unit), unit));
      const weightKg = ceiling === null ? 0 : Math.min(asked, ceiling);
      const needsWeight = weightKg === 0 && getExercise(e.exercise_id).equipment !== 'bodyweight';
      return {
        exerciseId: e.exercise_id,
        note: needsWeight ? `${e.note} First time: pick a weight that leaves about 3 reps in the tank.` : e.note,
        sets: Array.from({ length: clampInt(e.sets, 1, 6) }, () => ({ weightKg, reps, targetReps: reps, done: false })),
      };
    });
  if (!exercises.length) throw new Error('The AI returned an empty workout. Try rewording your request.');
  return { title: plan.title, summary: plan.summary, exercises };
}

function messageForStatus(status: number, detail: string): string {
  if (status === 401 || status === 403) return 'Your API key was rejected. Check it in the Profile tab.';
  if (status === 429) return 'Too many requests right now. Wait a minute and try again.';
  if (status >= 500) return 'The AI service is busy. Try again in a minute.';
  return `The AI request failed (${status}): ${detail}`;
}

export async function generateWorkout(
  request: string,
  profile: Profile,
  workouts: Workout[],
  apiKey: string,
  isWeb: boolean,
): Promise<PlannedWorkout> {
  const plan = await askClaude<AiPlan>({
    system: SYSTEM_PROMPT,
    prompt: buildPrompt(request, profile, workouts),
    schema: schema(),
    apiKey,
    isWeb,
  });
  return applyPlan(plan, profile, workouts);
}

/**
 * One request to Claude with a JSON answer in the given shape. Throws an Error with a message fit
 * to show the user.
 */
export async function askClaude<T>({ system, prompt, schema, apiKey, isWeb }: {
  system: string;
  prompt: string;
  schema: object;
  apiKey: string;
  isWeb: boolean;
}): Promise<T> {
  const body = await postMessages(
    {
      max_tokens: 16000,
      output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
      system,
      messages: [{ role: 'user', content: prompt }],
    },
    apiKey,
    isWeb,
  );
  if (body.stop_reason !== 'end_turn') throw new Error('The AI answer was cut off. Try a simpler request.');
  const text = body.content?.find((block: { type: string }) => block.type === 'text')?.text;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error('The AI sent back something unreadable. Try again.');
  }
}

/** One message of a chat, as the API wants it back on the next turn. */
export interface ChatTurn {
  role: 'user' | 'assistant';
  /** Exactly what was sent or received, so earlier turns replay unchanged. */
  content: any;
}

/**
 * A plain-text chat turn. Returns the reply's text and the full reply content, which must go back
 * unchanged with the next question: the conversation only ever grows at the end.
 */
export async function chat({ system, turns, apiKey, isWeb }: {
  system: string;
  turns: ChatTurn[];
  apiKey: string;
  isWeb: boolean;
}): Promise<{ text: string; content: any[] }> {
  const body = await postMessages(
    { max_tokens: 4000, output_config: { effort: 'low' }, system, messages: turns },
    apiKey,
    isWeb,
    60_000,
  );
  const content: any[] = Array.isArray(body.content) ? body.content : [];
  const text = content
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('\n')
    .trim();
  if (!text) throw new Error('The coach had nothing to say. Try asking another way.');
  return { text: body.stop_reason === 'max_tokens' ? `${text}…` : text, content };
}

/** Sends one Messages API request and returns the parsed body, or throws a message fit for the user. */
async function postMessages(payload: object, apiKey: string, isWeb: boolean, timeoutMs = TIMEOUT_MS): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let status: number;
  let ok: boolean;
  let body: any;
  try {
    const response = await fetch(API_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': API_VERSION,
        // Only needed for the browser preview used during development.
        ...(isWeb ? { 'anthropic-dangerous-direct-browser-access': 'true' } : {}),
      },
      body: JSON.stringify({ model: MODEL, ...payload }),
    });
    status = response.status;
    ok = response.ok;
    body = await response.json().catch(() => null);
  } catch {
    throw new Error(
      controller.signal.aborted ? 'The AI took too long to answer. Try again.' : 'No connection. Check your internet.',
    );
  } finally {
    clearTimeout(timer);
  }

  if (!ok) throw new Error(messageForStatus(status, body?.error?.message ?? 'unknown error'));
  if (body?.stop_reason === 'refusal') throw new Error('The AI declined that request. Try rewording it.');
  if (!body) throw new Error('The AI sent back something unreadable. Try again.');
  return body;
}

/** The lifter, in the shape every prompt uses. */
export function personFor(profile: Profile) {
  return {
    sex: profile.sex,
    age: profile.age,
    height_cm: Math.round(profile.heightCm),
    bodyweight: Number(formatNumber(toUnit(profile.weightKg, profile.unit))),
  };
}

export const allowedExercises = () => allExercises().map((e) => `${e.id}: ${e.name} (${e.group}, ${e.equipment})`);
