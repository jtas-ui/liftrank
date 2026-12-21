import type { Exercise } from './exercises';
import { settings } from './settings';
import type { Unit } from './types';

const LB_PER_KG = 2.2046226218;

export function toUnit(kg: number, unit: Unit): number {
  return unit === 'lb' ? kg * LB_PER_KG : kg;
}

export function fromUnit(value: number, unit: Unit): number {
  return unit === 'lb' ? value / LB_PER_KG : value;
}

/** Number only, at most one decimal: 135, 62.5 */
export function formatNumber(value: number): string {
  return String(Math.round(value * 10) / 10);
}

export function formatWeight(kg: number, unit: Unit): string {
  return `${formatNumber(toUnit(kg, unit))} ${unit}`;
}

/** Smallest step the lifter can load, in the display unit: 5 lb or 2.5 kg, or half that with small plates. */
export function plateStep(unit: Unit): number {
  return (unit === 'lb' ? 5 : 2.5) / (settings().smallSteps ? 2 : 1);
}

export function progressionStep(exercise: Exercise, unit: Unit): number {
  return plateStep(unit) * (exercise.bigJumps ? 2 : 1);
}

/** Round to a loadable weight and return kg. */
export function roundToPlates(kg: number, unit: Unit, mode: 'nearest' | 'down' = 'nearest'): number {
  const step = plateStep(unit);
  const steps = toUnit(kg, unit) / step;
  // The epsilon stops 134.9999 (a float round trip of 135) from dropping to 130.
  const whole = mode === 'down' ? Math.floor(steps + 1e-6) : Math.round(steps);
  return fromUnit(whole * step, unit);
}
