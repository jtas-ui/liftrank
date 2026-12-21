import type { Profile, Workout } from './types';

/**
 * How the score works
 * 1. Each set becomes an estimated one-rep max (Epley).
 * 2. DOTS, the powerlifting formula, adjusts it for bodyweight and sex.
 * 3. Small adjustments are made for age and height.
 * 4. The result is placed on a ladder of rank points (RP), 100 per division.
 */

export const RANKED_LIFTS = ['bench', 'squat', 'deadlift'] as const;
export type RankedLift = (typeof RANKED_LIFTS)[number];

const RANK_WINDOW_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

// ---------- one-rep max ----------

/** Epley gets unreliable for long sets, so extra reps past 12 earn nothing. */
const MAX_USEFUL_REPS = 12;

export function estimateOneRepMax(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps < 1) return 0;
  if (reps === 1) return weightKg;
  return weightKg * (1 + Math.min(reps, MAX_USEFUL_REPS) / 30);
}

export function weightForReps(oneRepMaxKg: number, reps: number): number {
  return reps <= 1 ? oneRepMaxKg : oneRepMaxKg / (1 + Math.min(reps, MAX_USEFUL_REPS) / 30);
}

// ---------- adjustments ----------

const DOTS = {
  male: { coef: [-307.75076, 24.0900756, -0.1918759221, 0.0007391293, -0.000001093], min: 40, max: 210 },
  female: { coef: [-57.96288, 13.6175032, -0.1126655495, 0.0005158568, -0.0000010706], min: 40, max: 150 },
};

export function dotsMultiplier(profile: Profile): number {
  const { coef, min, max } = DOTS[profile.sex];
  const bw = Math.min(max, Math.max(min, profile.weightKg));
  const denominator = coef.reduce((sum, c, power) => sum + c * bw ** power, 0);
  return 500 / denominator;
}

// Foster (juniors) and McCulloch (masters) age coefficients, interpolated between points.
const AGE_POINTS: [age: number, factor: number][] = [
  [14, 1.23], [15, 1.18], [16, 1.13], [17, 1.08], [18, 1.06], [19, 1.04], [20, 1.03], [21, 1.02], [22, 1.01],
  [23, 1], [40, 1], [45, 1.055], [50, 1.13], [55, 1.225], [60, 1.34], [65, 1.48], [70, 1.645],
];

export function interpolate(points: [number, number][], x: number): number {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    if (x <= x1) {
      const [x0, y0] = points[i - 1];
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return points[points.length - 1][1];
}

/**
 * No standard formula uses height once bodyweight is known. This is a small house rule: taller
 * lifters move the bar further, so they get half of that extra distance back, capped at 4%.
 */
export function heightFactor(profile: Profile): number {
  const average = profile.sex === 'male' ? 176 : 163;
  const adjustment = 0.5 * (profile.heightCm / average - 1);
  return 1 + Math.min(0.04, Math.max(-0.04, adjustment));
}

function adjustmentFactor(profile: Profile): number {
  return dotsMultiplier(profile) * interpolate(AGE_POINTS, profile.age) * heightFactor(profile);
}

// ---------- ladder ----------

export interface Tier {
  name: string;
  color: string;
  /** Adjusted three-lift total (DOTS scale) where the tier starts. */
  from: number;
}

/** An average regular lifter scores about 255, which is high Gold. */
export const TIERS: Tier[] = [
  // Colours match the emblems (src/emblem.ts), lightened where needed to read as text.
  { name: 'Copper', color: '#E5483F', from: 0 },
  { name: 'Bronze', color: '#D98F4E', from: 110 },
  { name: 'Silver', color: '#C2C6CC', from: 160 },
  { name: 'Gold', color: '#F2C42F', from: 215 },
  { name: 'Platinum', color: '#4FD0D6', from: 265 },
  { name: 'Emerald', color: '#36CF7F', from: 315 },
  { name: 'Diamond', color: '#A98BFF', from: 365 },
  { name: 'Champion', color: '#F0478F', from: 430 },
];

const DIVISIONS = ['V', 'IV', 'III', 'II', 'I'];
const RP_PER_TIER = 500;
const RP_PER_DIVISION = 100;
const CHAMPION_RP_PER_POINT = 10;

export interface Rank {
  tier: Tier;
  tierIndex: number;
  /** Empty for Champion, which has no divisions. */
  division: string;
  label: string;
  rp: number;
  /** 0-1 progress through the current division. */
  progress: number;
  /** Null once Champion is reached. */
  nextLabel: string | null;
}

export function rpFromScore(score: number): number {
  const top = TIERS.length - 1;
  if (score >= TIERS[top].from) {
    return Math.round(top * RP_PER_TIER + (score - TIERS[top].from) * CHAMPION_RP_PER_POINT);
  }
  let i = 0;
  while (score >= TIERS[i + 1].from) i++;
  const within = (score - TIERS[i].from) / (TIERS[i + 1].from - TIERS[i].from);
  return Math.floor((i + within) * RP_PER_TIER);
}

/** Inverse of rpFromScore, used to say how much more weight the next division needs. */
export function scoreFromRp(rp: number): number {
  const top = TIERS.length - 1;
  if (rp >= top * RP_PER_TIER) return TIERS[top].from + (rp - top * RP_PER_TIER) / CHAMPION_RP_PER_POINT;
  const i = Math.floor(rp / RP_PER_TIER);
  return TIERS[i].from + ((rp % RP_PER_TIER) / RP_PER_TIER) * (TIERS[i + 1].from - TIERS[i].from);
}

export function rankFromScore(score: number): Rank {
  const rp = rpFromScore(Math.max(0, score));
  const top = TIERS.length - 1;
  const tierIndex = Math.min(top, Math.floor(rp / RP_PER_TIER));
  const tier = TIERS[tierIndex];
  if (tierIndex === top) {
    return { tier, tierIndex, division: '', label: tier.name, rp, progress: 1, nextLabel: null };
  }
  const divisionIndex = Math.floor((rp % RP_PER_TIER) / RP_PER_DIVISION);
  const division = DIVISIONS[divisionIndex];
  const nextLabel =
    divisionIndex < 4
      ? `${tier.name} ${DIVISIONS[divisionIndex + 1]}`
      : tierIndex + 1 === top
        ? TIERS[top].name
        : `${TIERS[tierIndex + 1].name} V`;
  return {
    tier,
    tierIndex,
    division,
    label: `${tier.name} ${division}`,
    rp,
    progress: (rp % RP_PER_DIVISION) / RP_PER_DIVISION,
    nextLabel,
  };
}

// Approximate share of people who lift regularly that each score beats.
const PERCENTILE_POINTS: [number, number][] = [
  [0, 0], [115, 5], [175, 20], [255, 50], [333, 80], [420, 95], [520, 99], [620, 99.9],
];

export function percentileFromScore(score: number): number {
  return interpolate(PERCENTILE_POINTS, score);
}

// ---------- scoring a lifter ----------

/** Typical share of a three-lift total, so one lift can be placed on the same ladder. */
const LIFT_SHARE: Record<Profile['sex'], Record<RankedLift, number>> = {
  male: { bench: 0.255, squat: 0.345, deadlift: 0.4 },
  female: { bench: 0.24, squat: 0.35, deadlift: 0.41 },
};

/** Best estimated 1RM in the last 90 days, or all time if there is nothing that recent. */
export function bestOneRepMax(workouts: Workout[], exerciseId: string, now = Date.now()): number {
  let recent = 0;
  let allTime = 0;
  for (const workout of workouts) {
    const age = now - new Date(workout.date).getTime();
    for (const exercise of workout.exercises) {
      if (exercise.exerciseId !== exerciseId) continue;
      for (const set of exercise.sets) {
        if (!set.done) continue;
        const estimate = estimateOneRepMax(set.weightKg, set.reps);
        allTime = Math.max(allTime, estimate);
        if (age <= RANK_WINDOW_DAYS * DAY_MS) recent = Math.max(recent, estimate);
      }
    }
  }
  return recent || allTime;
}

export interface LiftResult {
  oneRepMaxKg: number;
  rank: Rank | null;
}

export interface Standing {
  lifts: Record<RankedLift, LiftResult>;
  /** Ranked lifts that still need a set before there is an overall rank. */
  missing: RankedLift[];
  overall: {
    score: number;
    totalKg: number;
    rank: Rank;
    percentile: number;
    /** Extra three-lift total needed for the next division; null at Champion. */
    kgToNext: number | null;
  } | null;
}

export function computeStanding(profile: Profile, workouts: Workout[], now = Date.now()): Standing {
  const factor = adjustmentFactor(profile);
  const lifts = {} as Record<RankedLift, LiftResult>;
  const missing: RankedLift[] = [];
  let totalKg = 0;

  for (const lift of RANKED_LIFTS) {
    const oneRepMaxKg = bestOneRepMax(workouts, lift, now);
    totalKg += oneRepMaxKg;
    if (oneRepMaxKg === 0) missing.push(lift);
    lifts[lift] = {
      oneRepMaxKg,
      rank: oneRepMaxKg ? rankFromScore((oneRepMaxKg * factor) / LIFT_SHARE[profile.sex][lift]) : null,
    };
  }

  if (missing.length) return { lifts, missing, overall: null };
  const score = totalKg * factor;
  const rank = rankFromScore(score);
  const nextRp = (Math.floor(rank.rp / RP_PER_DIVISION) + 1) * RP_PER_DIVISION;
  const kgToNext = rank.nextLabel ? (scoreFromRp(nextRp) - score) / factor : null;
  return {
    lifts,
    missing,
    overall: { score, totalKg, rank, percentile: percentileFromScore(score), kgToNext },
  };
}
