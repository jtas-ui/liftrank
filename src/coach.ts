import { askClaude } from './ai';
import type { PersonalRecord } from './gamify';
import { applyProgram, buildProgramPrompt, type Program, PROGRAM_SYSTEM_PROMPT, programSchema } from './program';
import type { Standing } from './ranks';
import { applyRecap, buildRecapPrompt, RECAP_SYSTEM_PROMPT, recapSchema } from './recap';
import type { Profile, Workout, WorkoutRecap } from './types';

export async function generateProgram(
  request: string,
  profile: Profile,
  workouts: Workout[],
  apiKey: string,
  isWeb: boolean,
): Promise<Program> {
  const raw = await askClaude<Parameters<typeof applyProgram>[0]>({
    system: PROGRAM_SYSTEM_PROMPT,
    prompt: buildProgramPrompt(request, profile, workouts),
    schema: programSchema(),
    apiKey,
    isWeb,
  });
  return applyProgram(raw);
}

export async function generateRecap(
  workout: Workout,
  profile: Profile,
  workouts: Workout[],
  before: Standing,
  after: Standing,
  records: PersonalRecord[],
  apiKey: string,
  isWeb: boolean,
): Promise<WorkoutRecap> {
  const raw = await askClaude<Parameters<typeof applyRecap>[0]>({
    system: RECAP_SYSTEM_PROMPT,
    prompt: buildRecapPrompt(workout, profile, workouts, before, after, records),
    schema: recapSchema(),
    apiKey,
    isWeb,
  });
  return applyRecap(raw);
}
