import { allowedExercises, personFor } from './ai';
import { allExercises, getExercise, isKnownExercise } from './exercises';
import { suggestNext, weightCeiling } from './progression';
import { bestOneRepMax, weightForReps } from './ranks';
import type { LoggedExercise, Profile, Unit, Workout } from './types';
import { formatNumber, roundToPlates, toUnit } from './units';

export interface ProgramExercise {
  exerciseId: string;
  sets: number;
  reps: number;
  /** Share of the estimated one-rep max to lift, 40-100; 0 means let the app pick from history. */
  percent: number;
  note: string;
}

export interface ProgramSession {
  /** "w2d3": week 2, day 3. */
  key: string;
  week: number;
  day: number;
  title: string;
  exercises: ProgramExercise[];
}

export interface Program {
  id: string;
  name: string;
  summary: string;
  createdAt: string;
  weeks: number;
  daysPerWeek: number;
  sessions: ProgramSession[];
  /** Session key -> the workout id that completed it, or "skipped". */
  done: Record<string, string>;
}

export const PROGRAM_SYSTEM_PROMPT = `You are a strength coach writing a multi-week training program for one person inside a workout tracking app.

Follow the person's request for length, days per week, goal and equipment. If they don't say, use 4 weeks and 3 days a week. Use at most 12 weeks and 6 days a week. Choose exercises only from the allowed list, with the hardest compound lifts first in each session.

Write every session: weeks times days_per_week sessions in total, numbered from week 1 day 1. Make the program progress: on main lifts, set percent_1rm (a share of the estimated one-rep max) and raise it from week to week while reps come down, and end with a lighter week if the program is 4 weeks or longer. Keep percent_1rm between 50 and 92, and keep it realistic for the reps (about 75 for 8 reps, 85 for 5, 90 for 3).

Use percent_1rm 0 for accessories, bodyweight exercises, and any lift without an estimated max; the app then picks the weight from the person's history. Balance the muscle groups across each week. Keep each note to one short sentence, and the summary to two sentences. If the request mentions pain or an injury, avoid loading that area and say in the summary that they should get it checked.`;

export function programSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['name', 'summary', 'weeks', 'days_per_week', 'sessions'],
    properties: {
      name: { type: 'string', description: 'Program name, at most 5 words' },
      summary: { type: 'string' },
      weeks: { type: 'integer' },
      days_per_week: { type: 'integer' },
      sessions: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['week', 'day', 'title', 'exercises'],
          properties: {
            week: { type: 'integer' },
            day: { type: 'integer' },
            title: { type: 'string', description: 'Short session name, like Heavy Lower' },
            exercises: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['exercise_id', 'sets', 'reps', 'percent_1rm', 'note'],
                properties: {
                  exercise_id: { type: 'string', enum: allExercises().map((e) => e.id) },
                  sets: { type: 'integer' },
                  reps: { type: 'integer' },
                  percent_1rm: { type: 'number' },
                  note: { type: 'string' },
                },
              },
            },
          },
        },
      },
    },
  };
}

export function buildProgramPrompt(request: string, profile: Profile, workouts: Workout[], now = new Date()): string {
  const { unit } = profile;
  const recent = workouts.filter((w) => now.getTime() - new Date(w.date).getTime() < 28 * 24 * 60 * 60 * 1000);
  const maxes = allExercises().flatMap((e) => {
    const best = bestOneRepMax(workouts, e.id, now.getTime());
    return best ? [{ exercise_id: e.id, estimated_one_rep_max: Number(formatNumber(toUnit(best, unit))) }] : [];
  });
  const data = {
    today: now.toISOString().slice(0, 10),
    unit,
    person: personFor(profile),
    workouts_in_last_4_weeks: recent.length,
    allowed_exercises: allowedExercises(),
    estimated_maxes: maxes,
  };
  return `${JSON.stringify(data)}\n\nThe program I want: ${request.trim()}`;
}

interface AiProgram {
  name: string;
  summary: string;
  weeks: number;
  days_per_week: number;
  sessions: {
    week: number;
    day: number;
    title: string;
    exercises: { exercise_id: string; sets: number; reps: number; percent_1rm: number; note: string }[];
  }[];
}

const clampInt = (v: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number(v) || 0)));
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function cleanExercise(raw: any): ProgramExercise | null {
  if (!raw || typeof raw.exercise_id !== 'string' || !isKnownExercise(raw.exercise_id)) return null;
  const percent = Number(raw.percent_1rm) || 0;
  return {
    exerciseId: raw.exercise_id,
    sets: clampInt(raw.sets, 1, 6),
    reps: clampInt(raw.reps, 1, 30),
    percent: percent > 0 ? clampInt(percent, 40, 100) : 0,
    note: text(raw.note, 200),
  };
}

/** Turns the model's answer into a program, dropping anything that doesn't fit. */
export function applyProgram(raw: AiProgram, now = new Date()): Program {
  const weeks = clampInt(raw.weeks, 1, 12);
  const daysPerWeek = clampInt(raw.days_per_week, 1, 7);
  const seen = new Set<string>();
  const sessions: ProgramSession[] = [];
  for (const s of Array.isArray(raw.sessions) ? raw.sessions : []) {
    const week = Math.round(Number(s?.week));
    const day = Math.round(Number(s?.day));
    const key = `w${week}d${day}`;
    if (!(week >= 1 && week <= weeks && day >= 1 && day <= daysPerWeek) || seen.has(key)) continue;
    const exercises = (Array.isArray(s.exercises) ? s.exercises : [])
      .map(cleanExercise)
      .filter((e: ProgramExercise | null): e is ProgramExercise => e !== null)
      .slice(0, 10);
    if (!exercises.length) continue;
    seen.add(key);
    sessions.push({ key, week, day, title: text(s.title, 40) || `Week ${week}, day ${day}`, exercises });
  }
  if (!sessions.length) throw new Error('The AI returned an empty program. Try rewording your request.');
  sessions.sort((a, b) => a.week - b.week || a.day - b.day);
  return {
    id: now.getTime().toString(36),
    name: text(raw.name, 40) || 'Program',
    summary: text(raw.summary, 400),
    createdAt: now.toISOString(),
    weeks,
    daysPerWeek,
    sessions,
    done: {},
  };
}

/** The first session not yet done or skipped; null once the program is finished. */
export function nextSession(program: Program): ProgramSession | null {
  return program.sessions.find((s) => !program.done[s.key]) ?? null;
}

/**
 * Weights for a session, worked out when it starts, so the program keeps up as the lifter gets
 * stronger. Nothing goes above what their history supports.
 */
export function sessionExercises(session: ProgramSession, workouts: Workout[], unit: Unit): LoggedExercise[] {
  return session.exercises.map((p) => {
    const bodyweight = getExercise(p.exerciseId).equipment === 'bodyweight';
    const best = bestOneRepMax(workouts, p.exerciseId);
    let weightKg = 0;
    let note = p.note;
    if (!bodyweight && best > 0) {
      // Without a percentage, aim for about two reps in reserve.
      const wanted = p.percent ? (best * p.percent) / 100 : weightForReps(best, p.reps + 2);
      const ceiling = weightCeiling(workouts, p.exerciseId, p.reps, unit) ?? wanted;
      weightKg = roundToPlates(Math.min(wanted, ceiling), unit, p.percent ? 'nearest' : 'down');
      if (p.percent) note = `${p.percent}% of your estimated max. ${note}`.trim();
    } else if (!bodyweight) {
      note = `${note} First time: pick a weight that leaves about 3 reps in the tank.`.trim();
    } else {
      const next = suggestNext(workouts, p.exerciseId, unit);
      if (next) note = `${note} Last time's pace: ${next.reps} reps.`.trim();
    }
    const known = bodyweight || weightKg > 0;
    return {
      exerciseId: p.exerciseId,
      note,
      sets: Array.from({ length: p.sets }, () => ({
        weightKg,
        reps: p.reps,
        targetReps: known ? p.reps : undefined,
        done: false,
      })),
    };
  });
}

/** Checks a program read from storage or a backup. */
export function readProgram(raw: any): Program | null {
  if (!raw || typeof raw.id !== 'string' || !Array.isArray(raw.sessions)) return null;
  const sessions: ProgramSession[] = raw.sessions
    .map((s: any): ProgramSession | null => {
      if (!s || typeof s.key !== 'string' || !Array.isArray(s.exercises)) return null;
      const exercises = s.exercises
        .filter((e: any) => e && typeof e.exerciseId === 'string')
        .map((e: any) => ({
          exerciseId: e.exerciseId,
          sets: clampInt(e.sets, 1, 6),
          reps: clampInt(e.reps, 1, 30),
          percent: Number(e.percent) > 0 ? clampInt(e.percent, 40, 100) : 0,
          note: text(e.note, 200),
        }));
      return exercises.length
        ? { key: s.key, week: clampInt(s.week, 1, 12), day: clampInt(s.day, 1, 7), title: text(s.title, 40), exercises }
        : null;
    })
    .filter((s: ProgramSession | null): s is ProgramSession => s !== null);
  if (!sessions.length) return null;
  const done: Record<string, string> = {};
  if (raw.done && typeof raw.done === 'object') {
    for (const [k, v] of Object.entries(raw.done)) if (typeof v === 'string') done[k] = v;
  }
  return {
    id: raw.id,
    name: text(raw.name, 40) || 'Program',
    summary: text(raw.summary, 400),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
    weeks: clampInt(raw.weeks, 1, 12),
    daysPerWeek: clampInt(raw.daysPerWeek, 1, 7),
    sessions,
    done,
  };
}
