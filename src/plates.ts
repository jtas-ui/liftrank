import type { Unit } from './types';
import { toUnit } from './units';

export const BAR = { lb: 45, kg: 20 } as const;
const PLATES = { lb: [45, 35, 25, 10, 5, 2.5], kg: [25, 20, 15, 10, 5, 2.5, 1.25] } as const;

export interface PlateLoad {
  /** Plates for one side, heaviest first, in the display unit. */
  perSide: number[];
  /** Weight that standard plates cannot make, per side (0 when exact). */
  leftover: number;
}

/** Null when the weight is no more than the empty bar. */
export function platesPerSide(totalKg: number, unit: Unit): PlateLoad | null {
  const total = Math.round(toUnit(totalKg, unit) * 100) / 100;
  let side = (total - BAR[unit]) / 2;
  if (side <= 0) return null;
  const perSide: number[] = [];
  for (const plate of PLATES[unit]) {
    while (side >= plate - 1e-6) {
      perSide.push(plate);
      side -= plate;
    }
  }
  return { perSide, leftover: Math.round(side * 100) / 100 };
}
