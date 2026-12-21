import { settings } from './settings';
import type { Unit } from './types';
import { toUnit } from './units';

/** The lifter's bar, in the display unit. */
export const barWeight = (unit: Unit): number => settings().bar[unit];

export interface PlateLoad {
  /** Plates for one side, heaviest first, in the display unit. */
  perSide: number[];
  /** Weight that the lifter's plates cannot make, per side (0 when exact). */
  leftover: number;
}

/** Null when the weight is no more than the empty bar. */
export function platesPerSide(totalKg: number, unit: Unit): PlateLoad | null {
  const total = Math.round(toUnit(totalKg, unit) * 100) / 100;
  let side = (total - barWeight(unit)) / 2;
  if (side <= 0) return null;
  const perSide: number[] = [];
  for (const plate of [...settings().plates[unit]].sort((a, b) => b - a)) {
    while (side >= plate - 1e-6) {
      perSide.push(plate);
      side -= plate;
    }
  }
  return { perSide, leftover: Math.round(side * 100) / 100 };
}
