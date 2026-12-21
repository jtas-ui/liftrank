import { getExercise, GROUPS, type MuscleGroup } from './exercises';
import { computeStanding, estimateOneRepMax, RANKED_LIFTS, TIERS } from './ranks';
import type { Profile, SetEntry, Unit, Workout } from './types';
import { formatNumber, formatWeight, toUnit } from './units';

/**
 * Everything here is worked out from the workout log, so nothing extra is stored: deleting or
 * restoring workouts always leaves XP, streaks, quests and badges consistent.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const KG_PER_LB = 1 / 2.2046226218;

const byDate = (workouts: Workout[]) => [...workouts].sort((a, b) => a.date.localeCompare(b.date));
const doneSets = (sets: SetEntry[]) => sets.filter((s) => s.done && s.reps > 0 && !s.warmup);

// ---------- personal records ----------

export type RecordKind = 'weight' | 'e1rm' | 'reps';

export interface PersonalRecord {
  exerciseId: string;
  kind: RecordKind;
  /** kg for weight and e1rm, a count for reps. */
  value: number;
  previous: number;
  /** For weight records: the reps done at that weight. */
  reps?: number;
}

/** "Bench Press: 245 lb × 5 (was 235)" */
export function recordText(record: PersonalRecord, unit: Unit): string {
  const name = getExercise(record.exerciseId).name;
  if (record.kind === 'reps') return `${name}: ${record.value} reps (was ${record.previous})`;
  if (record.kind === 'weight') {
    return `${name}: ${formatWeight(record.value, unit)} × ${record.reps} (was ${formatNumber(toUnit(record.previous, unit))})`;
  }
  return `${name}: est. max ${formatWeight(record.value, unit)} (was ${formatNumber(toUnit(record.previous, unit))})`;
}

interface Bests {
  weight: number;
  repsAtWeight: number;
  e1rm: number;
  reps: number;
}

function bestsOf(sets: SetEntry[]): Bests | null {
  const done = doneSets(sets);
  if (!done.length) return null;
  const heaviest = done.reduce((a, b) => (b.weightKg > a.weightKg || (b.weightKg === a.weightKg && b.reps > a.reps) ? b : a));
  return {
    weight: heaviest.weightKg,
    repsAtWeight: heaviest.reps,
    e1rm: Math.max(...done.map((s) => estimateOneRepMax(s.weightKg, s.reps))),
    reps: Math.max(...done.map((s) => s.reps)),
  };
}

/**
 * One record per exercise at most: a heavier weight beats a better estimated max (more reps at a
 * weight), and bodyweight moves count reps. The first time an exercise is logged is not a record.
 */
function compare(previous: Bests, now: Bests, exerciseId: string): PersonalRecord | null {
  const weighted = now.weight > 0 || previous.weight > 0;
  if (!weighted) {
    return now.reps > previous.reps ? { exerciseId, kind: 'reps', value: now.reps, previous: previous.reps } : null;
  }
  if (now.weight > previous.weight + 0.01) {
    return { exerciseId, kind: 'weight', value: now.weight, previous: previous.weight, reps: now.repsAtWeight };
  }
  if (now.e1rm > previous.e1rm + 0.01) return { exerciseId, kind: 'e1rm', value: now.e1rm, previous: previous.e1rm };
  return null;
}

function merge(a: Bests | undefined, b: Bests): Bests {
  if (!a) return b;
  const heavier = b.weight > a.weight || (b.weight === a.weight && b.repsAtWeight > a.repsAtWeight);
  return {
    weight: heavier ? b.weight : a.weight,
    repsAtWeight: heavier ? b.repsAtWeight : a.repsAtWeight,
    e1rm: Math.max(a.e1rm, b.e1rm),
    reps: Math.max(a.reps, b.reps),
  };
}

/** Records set in each workout, keyed by workout id. */
export function recordsByWorkout(workouts: Workout[]): Map<string, PersonalRecord[]> {
  const bests = new Map<string, Bests>();
  const result = new Map<string, PersonalRecord[]>();
  for (const workout of byDate(workouts)) {
    const found: PersonalRecord[] = [];
    const sessionBests = new Map<string, Bests>();
    for (const exercise of workout.exercises) {
      const b = bestsOf(exercise.sets);
      if (b) sessionBests.set(exercise.exerciseId, merge(sessionBests.get(exercise.exerciseId), b));
    }
    for (const [id, now] of sessionBests) {
      const previous = bests.get(id);
      const record = previous && compare(previous, now, id);
      if (record) found.push(record);
      bests.set(id, merge(previous, now));
    }
    result.set(workout.id, found);
  }
  return result;
}

export interface ExerciseRecords {
  heaviestKg: number;
  heaviestReps: number;
  bestE1rmKg: number;
  mostReps: number;
}

export function exerciseRecords(workouts: Workout[], exerciseId: string): ExerciseRecords | null {
  let bests: Bests | undefined;
  for (const w of workouts) {
    for (const e of w.exercises) {
      if (e.exerciseId !== exerciseId) continue;
      const b = bestsOf(e.sets);
      if (b) bests = merge(bests, b);
    }
  }
  return bests
    ? { heaviestKg: bests.weight, heaviestReps: bests.repsAtWeight, bestE1rmKg: bests.e1rm, mostReps: bests.reps }
    : null;
}

// ---------- weeks and streaks ----------

/** Local midnight of the Monday that starts the week. */
export function weekStart(date: Date | string): Date {
  const d = new Date(date);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
}

const weekKey = (date: Date | string) => weekStart(date).toDateString();
/** Whole weeks since a fixed Monday; rounding absorbs daylight-saving hours. */
const weekNumber = (date: Date | string) => Math.round((weekStart(date).getTime() - new Date(2024, 0, 1).getTime()) / (7 * DAY_MS));

export interface Streak {
  /** Weeks in a row with at least one workout. A week in progress without one yet does not break it. */
  current: number;
  best: number;
  trainedThisWeek: boolean;
}

export function weeklyStreak(workouts: Workout[], now = new Date()): Streak {
  const weeks = new Set(workouts.map((w) => weekNumber(w.date)));
  const thisWeek = weekNumber(now);
  const trainedThisWeek = weeks.has(thisWeek);
  let current = 0;
  for (let w = trainedThisWeek ? thisWeek : thisWeek - 1; weeks.has(w); w--) current++;
  let best = 0;
  for (const w of weeks) {
    if (weeks.has(w - 1)) continue;
    let run = 0;
    while (weeks.has(w + run)) run++;
    best = Math.max(best, run);
  }
  return { current, best, trainedThisWeek };
}

// ---------- muscle balance ----------

export interface MuscleSets {
  group: MuscleGroup;
  /** Working sets this week so far. */
  thisWeek: number;
  /** Average working sets per week over the four weeks before this one. */
  average: number;
}

/** Working sets per muscle group, counted by each exercise's main muscle. */
export function muscleBalance(workouts: Workout[], now = new Date()): MuscleSets[] {
  const thisWeek = weekNumber(now);
  const current = new Map<MuscleGroup, number>();
  const before = new Map<MuscleGroup, number>();
  for (const w of workouts) {
    const age = thisWeek - weekNumber(w.date);
    if (age < 0 || age > 4) continue;
    const into = age === 0 ? current : before;
    for (const e of w.exercises) {
      const group = getExercise(e.exerciseId).group;
      into.set(group, (into.get(group) ?? 0) + doneSets(e.sets).length);
    }
  }
  return GROUPS.map((group) => ({
    group,
    thisWeek: current.get(group) ?? 0,
    average: Math.round(((before.get(group) ?? 0) / 4) * 10) / 10,
  }));
}

// ---------- weekly quests ----------

export interface Quest {
  id: string;
  title: string;
  progress: number;
  target: number;
  done: boolean;
  xp: number;
}

interface WeekStats {
  sessions: number;
  sets: number;
  reps: number;
  records: number;
  legDays: number;
  rankedLifts: number;
}

const QUEST_XP = 150;

const QUEST_POOL: { id: string; title: string; target: number; measure: (s: WeekStats) => number }[] = [
  { id: 'sessions', title: 'Train 3 times', target: 3, measure: (s) => s.sessions },
  { id: 'sets', title: 'Finish 40 sets', target: 40, measure: (s) => s.sets },
  { id: 'record', title: 'Set a personal record', target: 1, measure: (s) => s.records },
  { id: 'legs', title: 'Train legs twice', target: 2, measure: (s) => s.legDays },
  { id: 'big3', title: 'Train bench, squat and deadlift', target: 3, measure: (s) => s.rankedLifts },
  { id: 'reps', title: 'Do 300 reps', target: 300, measure: (s) => s.reps },
];

/** Three quests a week, picked the same way every time for that week. */
export function questIdsForWeek(week: number): string[] {
  const ids = QUEST_POOL.map((q) => q.id);
  let seed = (week * 2654435761) >>> 0;
  const picked: string[] = [];
  while (picked.length < 3) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const id = ids[seed % ids.length];
    if (!picked.includes(id)) picked.push(id);
  }
  return picked;
}

function weekStats(workouts: Workout[], records: Map<string, PersonalRecord[]>): WeekStats {
  const ranked = new Set<string>();
  let sets = 0;
  let reps = 0;
  let legDays = 0;
  let recordCount = 0;
  for (const w of workouts) {
    let legs = false;
    for (const e of w.exercises) {
      const done = doneSets(e.sets);
      if (!done.length) continue;
      sets += done.length;
      reps += done.reduce((sum, s) => sum + s.reps, 0);
      if (getExercise(e.exerciseId).group === 'Legs' || e.exerciseId === 'deadlift') legs = true;
      if ((RANKED_LIFTS as readonly string[]).includes(e.exerciseId)) ranked.add(e.exerciseId);
    }
    if (legs) legDays++;
    recordCount += records.get(w.id)?.length ?? 0;
  }
  return { sessions: workouts.length, sets, reps, records: recordCount, legDays, rankedLifts: ranked.size };
}

function questsFor(week: number, workouts: Workout[], records: Map<string, PersonalRecord[]>): Quest[] {
  const stats = weekStats(workouts, records);
  return questIdsForWeek(week).map((id) => {
    const q = QUEST_POOL.find((p) => p.id === id)!;
    const progress = Math.min(q.target, q.measure(stats));
    return { id, title: q.title, target: q.target, progress, done: progress >= q.target, xp: QUEST_XP };
  });
}

// ---------- XP and levels ----------

export const XP = { workout: 50, set: 5, record: 50, quest: QUEST_XP } as const;

/** Each level needs 250 XP more than the one before: 250 for level 2, 750 total for level 3. */
export function xpToReach(level: number): number {
  return (250 * (level - 1) * level) / 2;
}

export interface Level {
  level: number;
  xp: number;
  /** XP earned inside the current level, and the size of that level. */
  into: number;
  size: number;
}

export function levelFromXp(xp: number): Level {
  let level = 1;
  while (xp >= xpToReach(level + 1)) level++;
  return { level, xp, into: xp - xpToReach(level), size: xpToReach(level + 1) - xpToReach(level) };
}

export function workoutXp(workout: Workout, records: PersonalRecord[]): number {
  const sets = workout.exercises.reduce((n, e) => n + doneSets(e.sets).length, 0);
  return XP.workout + XP.set * sets + XP.record * records.length;
}

// ---------- achievements ----------

export interface Achievement {
  id: string;
  title: string;
  description: string;
  /** ISO date it was earned, or null while locked. */
  earnedAt: string | null;
}

/** Bar plus n plates a side: 45 lb plates in lb, 20 kg plates in kg. */
function plateWeightKg(plates: number, unit: Unit): number {
  return unit === 'lb' ? (45 + 90 * plates) * KG_PER_LB : 20 + 40 * plates;
}

const PLATE_BADGES: [lift: string, plates: number][] = [
  ['bench', 1], ['bench', 2], ['bench', 3],
  ['squat', 2], ['squat', 3], ['squat', 4],
  ['deadlift', 3], ['deadlift', 4], ['deadlift', 5],
];
const PLATE_WORDS = ['', 'One', 'Two', 'Three', 'Four', 'Five'];

// ---------- rank history ----------

export interface RankPoint {
  date: string;
  rp: number;
  tierIndex: number;
}

/** The overall rank right after each workout, using the body weight in the profile. */
export function rankHistory(profile: Profile, workouts: Workout[]): RankPoint[] {
  const sorted = byDate(workouts);
  const points: RankPoint[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const at = new Date(sorted[i].date).getTime();
    const overall = computeStanding(profile, sorted.slice(0, i + 1), at).overall;
    if (overall) points.push({ date: sorted[i].date, rp: overall.rank.rp, tierIndex: overall.rank.tierIndex });
  }
  return points;
}

// ---------- everything together ----------

export interface Progress {
  level: Level;
  streak: Streak;
  quests: Quest[];
  achievements: Achievement[];
  ranks: RankPoint[];
  records: Map<string, PersonalRecord[]>;
}

export function computeProgress(profile: Profile, workouts: Workout[], now = new Date()): Progress {
  const sorted = byDate(workouts);
  const records = recordsByWorkout(sorted);
  const ranks = rankHistory(profile, sorted);
  const { unit } = profile;

  // Group workouts by week, in order.
  const weeks = new Map<number, Workout[]>();
  for (const w of sorted) {
    const n = weekNumber(w.date);
    weeks.set(n, [...(weeks.get(n) ?? []), w]);
  }

  let xp = 0;
  const earned = new Map<string, string>();
  const earn = (id: string, date: string) => {
    if (!earned.has(id)) earned.set(id, date);
  };

  let count = 0;
  let recordTotal = 0;
  let run = 0;
  let lastWeek: number | null = null;

  for (const [week, list] of weeks) {
    run = lastWeek !== null && week === lastWeek + 1 ? run + 1 : 1;
    lastWeek = week;
    const completed = new Set<string>();
    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      const found = records.get(w.id) ?? [];
      xp += workoutXp(w, found);
      count++;
      recordTotal += found.length;

      if (count === 1) earn('first-workout', w.date);
      if (count === 10) earn('workouts-10', w.date);
      if (count === 50) earn('workouts-50', w.date);
      if (count === 100) earn('workouts-100', w.date);
      if (recordTotal >= 1) earn('first-record', w.date);
      if (recordTotal >= 25) earn('records-25', w.date);
      if (run >= 4) earn('streak-4', w.date);
      if (run >= 12) earn('streak-12', w.date);

      for (const e of w.exercises) {
        for (const [lift, plates] of PLATE_BADGES) {
          if (e.exerciseId === lift && doneSets(e.sets).some((s) => s.weightKg >= plateWeightKg(plates, unit) - 0.05)) {
            earn(`${lift}-${plates}`, w.date);
          }
        }
      }

      // Quests pay out as soon as the workout that finishes them is logged.
      for (const quest of questsFor(week, list.slice(0, i + 1), records)) {
        if (quest.done && !completed.has(quest.id)) {
          completed.add(quest.id);
          xp += quest.xp;
          earn('first-quest', w.date);
          if (completed.size === 3) earn('quest-sweep', w.date);
        }
      }
    }
  }

  for (const point of ranks) {
    for (let t = 2; t <= point.tierIndex; t++) earn(`tier-${t}`, point.date);
  }

  const plateBadges = PLATE_BADGES.map(([lift, plates]) => {
    const weight = Math.round(unit === 'lb' ? 45 + 90 * plates : 20 + 40 * plates);
    return {
      id: `${lift}-${plates}`,
      title: `${PLATE_WORDS[plates]}-plate ${getExercise(lift).name.replace(' Press', '').toLowerCase()}`,
      description: `${getExercise(lift).name} ${weight} ${unit} for a rep.`,
    };
  });

  const list: Omit<Achievement, 'earnedAt'>[] = [
    { id: 'first-workout', title: 'First rep', description: 'Finish your first workout.' },
    { id: 'workouts-10', title: 'Regular', description: 'Finish 10 workouts.' },
    { id: 'workouts-50', title: 'Dedicated', description: 'Finish 50 workouts.' },
    { id: 'workouts-100', title: 'Centurion', description: 'Finish 100 workouts.' },
    { id: 'first-record', title: 'Personal best', description: 'Set your first personal record.' },
    { id: 'records-25', title: 'Record breaker', description: 'Set 25 personal records.' },
    { id: 'streak-4', title: 'On a roll', description: 'Train 4 weeks in a row.' },
    { id: 'streak-12', title: 'Unstoppable', description: 'Train 12 weeks in a row.' },
    { id: 'first-quest', title: 'Quest complete', description: 'Finish a weekly quest.' },
    { id: 'quest-sweep', title: 'Clean sweep', description: 'Finish all three quests in one week.' },
    ...plateBadges,
    ...TIERS.slice(2).map((tier, i) => ({ id: `tier-${i + 2}`, title: `${tier.name} lifter`, description: `Reach ${tier.name}.` })),
  ];

  const thisWeek = weekNumber(now);
  return {
    level: levelFromXp(xp),
    streak: weeklyStreak(sorted, now),
    quests: questsFor(thisWeek, weeks.get(thisWeek) ?? [], records),
    achievements: list.map((a) => ({ ...a, earnedAt: earned.get(a.id) ?? null })),
    ranks,
    records,
  };
}

export interface Gains {
  xp: number;
  levelUp: number | null;
  records: PersonalRecord[];
  quests: Quest[];
  achievements: Achievement[];
}

/** What one newly logged workout earned, for the result screen. */
export function gainsFrom(before: Progress, after: Progress, workoutId: string): Gains {
  const had = new Set(before.achievements.filter((a) => a.earnedAt).map((a) => a.id));
  const doneBefore = new Set(before.quests.filter((q) => q.done).map((q) => q.id));
  return {
    xp: after.level.xp - before.level.xp,
    levelUp: after.level.level > before.level.level ? after.level.level : null,
    records: after.records.get(workoutId) ?? [],
    quests: after.quests.filter((q) => q.done && !doneBefore.has(q.id)),
    achievements: after.achievements.filter((a) => a.earnedAt && !had.has(a.id)),
  };
}
