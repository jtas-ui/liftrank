import { chat, type ChatTurn, personFor } from './ai';
import { getExercise } from './exercises';
import { sessionsFor } from './progression';
import type { Profile, SetEntry, Workout } from './types';
import { formatNumber, toUnit } from './units';

export const ASK_COACH_SYSTEM_PROMPT = `You are a strength coach standing next to someone in the middle of a workout. They use a workout tracking app and ask you quick questions between sets: form, technique, what a muscle should feel like, swaps when equipment is taken, how heavy to go.

Every question comes with a snapshot of their workout so far and their recent history for those exercises. Use it to make answers specific to them.

Keep answers short enough to read during a rest: usually 2 to 5 sentences or a few short bullet points, no headings. Give concrete cues they can use on the next set. Don't repeat the question back.

If they describe sharp pain, numbness, or pain that gets worse as they lift, tell them to stop that exercise and get it checked by a professional, and suggest something that doesn't load the area. Don't diagnose injuries.`;

export interface CoachMessage {
  role: 'user' | 'assistant';
  /** What the chat shows. */
  text: string;
  /** What goes back to the API on the next turn. */
  turn: ChatTurn;
}

/** The workout so far, attached to each question so the coach always sees the latest sets. */
export function workoutSnapshot(workout: Workout, profile: Profile, history: Workout[], focusId: string | null): string {
  const { unit } = profile;
  const weight = (kg: number) => Number(formatNumber(toUnit(kg, unit)));
  const sets = (list: SetEntry[]) =>
    list.map((s) => `${s.warmup ? 'warm-up ' : ''}${weight(s.weightKg)}x${s.reps}${s.done ? ' done' : ''}`).join(', ');
  return JSON.stringify({
    unit,
    person: personFor(profile),
    asking_about: focusId ? getExercise(focusId).name : null,
    workout_so_far: workout.exercises.map((e) => ({
      exercise: getExercise(e.exerciseId).name,
      equipment: getExercise(e.exerciseId).equipment,
      sets: sets(e.sets),
      ...(e.effort ? { felt: e.effort } : {}),
    })),
    recent_history: workout.exercises.map((e) => ({
      exercise: getExercise(e.exerciseId).name,
      last_sessions: sessionsFor(history, e.exerciseId)
        .slice(-2)
        .map((s) => ({ date: s.date.slice(0, 10), sets: sets(s.sets) })),
    })),
  });
}

/** The question as sent: the latest snapshot, then what they typed. */
export function questionTurn(question: string, snapshot: string): ChatTurn {
  return { role: 'user', content: `<workout>${snapshot}</workout>\n\n${question.trim()}` };
}

export async function askCoach(
  previous: CoachMessage[],
  question: string,
  snapshot: string,
  apiKey: string,
  isWeb: boolean,
): Promise<CoachMessage[]> {
  const asked: CoachMessage = { role: 'user', text: question.trim(), turn: questionTurn(question, snapshot) };
  const reply = await chat({
    system: ASK_COACH_SYSTEM_PROMPT,
    turns: [...previous.map((m) => m.turn), asked.turn],
    apiKey,
    isWeb,
  });
  return [...previous, asked, { role: 'assistant', text: reply.text, turn: { role: 'assistant', content: reply.content } }];
}

/** Starting points shown before the first question. */
export function suggestedQuestions(focusId: string | null): string[] {
  if (!focusId) {
    return ['How should I pace the rest of this workout?', 'What should I eat after this?', 'Is this workout balanced?'];
  }
  const name = getExercise(focusId).name;
  return [`What are the key form cues for ${name}?`, `What can I swap ${name} for if it's taken?`, `How heavy should my next set of ${name} be?`];
}
