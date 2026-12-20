export type Sex = 'male' | 'female';
export type Unit = 'lb' | 'kg';

/** Height and weight are always stored in metric; `unit` only affects display. */
export interface Profile {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  unit: Unit;
}

export interface SetEntry {
  /** 0 means "not chosen yet" or an unloaded bodyweight set. */
  weightKg: number;
  reps: number;
  /** What the plan asked for, if this set came from a plan. */
  targetReps?: number;
  done: boolean;
}

export interface LoggedExercise {
  exerciseId: string;
  sets: SetEntry[];
  note?: string;
}

export interface BodyweightEntry {
  /** ISO timestamp at local noon of the day it was logged; one entry per day. */
  date: string;
  weightKg: number;
}

export interface Workout {
  id: string;
  /** ISO timestamp. */
  date: string;
  title: string;
  exercises: LoggedExercise[];
}
