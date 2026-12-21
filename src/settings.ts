import type { Unit } from './types';

export interface Settings {
  /** Use half the usual jump: 2.5 lb or 1.25 kg, for people with small plates. */
  smallSteps: boolean;
  /** Bar weight in each unit. */
  bar: Record<Unit, number>;
  /** The plates the lifter owns, heaviest first, in each unit. */
  plates: Record<Unit, number[]>;
  restTimer: boolean;
  /** Seconds of rest after a set of a barbell lift. */
  restBig: number;
  /** Seconds of rest after a set of anything else. */
  restOther: number;
  restVibrate: boolean;
  /** Add warm-up sets to the first barbell lift of every new workout. */
  autoWarmups: boolean;
  /** Ask for the coach's recap as soon as a workout is finished. */
  autoRecap: boolean;
  haptics: boolean;
  confetti: boolean;
}

export const BAR_CHOICES: Record<Unit, number[]> = { lb: [45, 35, 15], kg: [20, 15, 10] };
export const PLATE_CHOICES: Record<Unit, number[]> = {
  lb: [45, 35, 25, 10, 5, 2.5, 1.25],
  kg: [25, 20, 15, 10, 5, 2.5, 1.25, 0.5],
};
export const REST_BIG_CHOICES = [120, 150, 180, 240, 300];
export const REST_OTHER_CHOICES = [45, 60, 90, 120];

export const DEFAULT_SETTINGS: Settings = {
  smallSteps: false,
  bar: { lb: 45, kg: 20 },
  plates: { lb: [45, 35, 25, 10, 5, 2.5], kg: [25, 20, 15, 10, 5, 2.5, 1.25] },
  restTimer: true,
  restBig: 180,
  restOther: 90,
  restVibrate: true,
  autoWarmups: false,
  autoRecap: true,
  haptics: true,
  confetti: true,
};

// The rest of the app reads settings through here, the same way custom exercises work, so the
// pure helpers (rounding, plates, warm-ups) don't need a settings argument threaded through them.
let current: Settings = DEFAULT_SETTINGS;

export function applySettings(next: Settings): void {
  current = next;
}

export function settings(): Settings {
  return current;
}

const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const pick = (v: unknown, choices: number[], fallback: number) =>
  typeof v === 'number' && choices.includes(v) ? v : fallback;

/** Checks settings read from storage or a backup; anything missing or odd falls back to the default. */
export function readSettings(raw: any): Settings {
  const d = DEFAULT_SETTINGS;
  if (!raw || typeof raw !== 'object') return d;
  const plates = (unit: Unit) => {
    const list = Array.isArray(raw.plates?.[unit])
      ? PLATE_CHOICES[unit].filter((p) => raw.plates[unit].includes(p))
      : d.plates[unit];
    return list.length ? list : d.plates[unit];
  };
  return {
    smallSteps: bool(raw.smallSteps, d.smallSteps),
    bar: { lb: pick(raw.bar?.lb, BAR_CHOICES.lb, d.bar.lb), kg: pick(raw.bar?.kg, BAR_CHOICES.kg, d.bar.kg) },
    plates: { lb: plates('lb'), kg: plates('kg') },
    restTimer: bool(raw.restTimer, d.restTimer),
    restBig: pick(raw.restBig, REST_BIG_CHOICES, d.restBig),
    restOther: pick(raw.restOther, REST_OTHER_CHOICES, d.restOther),
    restVibrate: bool(raw.restVibrate, d.restVibrate),
    autoWarmups: bool(raw.autoWarmups, d.autoWarmups),
    autoRecap: bool(raw.autoRecap, d.autoRecap),
    haptics: bool(raw.haptics, d.haptics),
    confetti: bool(raw.confetti, d.confetti),
  };
}
