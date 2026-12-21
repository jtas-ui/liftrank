// Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const ranks = require('../.test-build/ranks.js');
const progression = require('../.test-build/progression.js');
const units = require('../.test-build/units.js');
const ai = require('../.test-build/ai.js');
const demo = require('../.test-build/demo.js');
const backup = require('../.test-build/backup.js');
const plates = require('../.test-build/plates.js');
const rest = require('../.test-build/rest.js');
const bodyweight = require('../.test-build/bodyweight.js');
const gamify = require('../.test-build/gamify.js');
const warmup = require('../.test-build/warmup.js');
const exercises = require('../.test-build/exercises.js');
const program = require('../.test-build/program.js');
const recap = require('../.test-build/recap.js');
const settings = require('../.test-build/settings.js');
const coachChat = require('../.test-build/coachChat.js');
const emblem = require('../.test-build/emblem.js');

test('emblems: every tier draws, numerals for Copper to Gold, a star from Platinum', () => {
  for (let t = 0; t < ranks.TIERS.length; t++) {
    const svg = emblem.emblemSvg(t, t < 7 ? 'III' : '');
    assert.ok(svg.startsWith('<svg') && !svg.includes('NaN') && !svg.includes('undefined'), `tier ${t}`);
  }
  // III is three blocks; V and IV draw a V.
  const blocks = (division) => emblem.emblemShapes(0, division).filter((s) => s.kind === 'rect' && s.fill === '#FFFFFF').length;
  assert.equal(blocks('III'), 3);
  assert.equal(blocks('IV'), 1);
  assert.equal(blocks('V'), 0);
  // Platinum to Diamond: numerals for V to II, a star for I; Champion is always the star.
  const hasStar = (t, d) => emblem.emblemShapes(t, d).some((s) => s.kind === 'poly' && s.points.split(' ').length === 10 && s.fill !== 'none');
  const numeralBlocks = (t, d) => emblem.emblemShapes(t, d).filter((s) => s.kind === 'rect' && s.fill === '#FFFFFF').length;
  assert.equal(hasStar(4, 'II'), false);
  assert.equal(numeralBlocks(4, 'II'), 2);
  assert.equal(numeralBlocks(6, 'III'), 3);
  assert.equal(hasStar(5, 'I'), true);
  assert.equal(hasStar(7, ''), true);
  assert.ok(emblem.emblemShapes(null).some((s) => s.kind === 'text' && s.text === '?'));
  assert.equal(emblem.EMBLEM_COLORS.length, ranks.TIERS.length);
});

/** Marks the last exercise of a test workout with how it felt. */
const felt = (w, effort) => ({ ...w, exercises: w.exercises.map((e) => ({ ...e, effort })) });

const LB = 2.2046226218;
const lb = (v) => v / LB;
const profile = { sex: 'male', age: 25, heightCm: 176, weightKg: lb(180), unit: 'lb' };
const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();

/** sets: [weightLb, reps, targetReps?, done?] */
const workout = (exerciseId, date, ...sets) => ({
  id: `${exerciseId}-${date}`,
  date,
  title: 't',
  exercises: [
    {
      exerciseId,
      sets: sets.map(([w, reps, targetReps, done = true]) => ({ weightKg: lb(w), reps, targetReps, done })),
    },
  ],
});
const inLb = (kg) => Math.round(kg * LB * 10) / 10;

test('one-rep max: a single is itself, reps raise it, long sets are capped', () => {
  assert.equal(ranks.estimateOneRepMax(100, 1), 100);
  assert.ok(Math.abs(ranks.estimateOneRepMax(100, 5) - 116.667) < 0.01);
  assert.equal(ranks.estimateOneRepMax(100, 12), ranks.estimateOneRepMax(100, 40));
  assert.equal(ranks.estimateOneRepMax(0, 10), 0);
});

test('DOTS matches a published worked example (90 kg man, 600 kg total = 387.96)', () => {
  const score = 600 * ranks.dotsMultiplier({ ...profile, weightKg: 90 });
  assert.ok(Math.abs(score - 387.96) < 0.1, `got ${score}`);
});

test('an intermediate 180 lb lifter (211/285/330) lands in Gold near the middle', () => {
  const log = [
    workout('bench', daysAgo(1), [211, 1]),
    workout('squat', daysAgo(1), [285, 1]),
    workout('deadlift', daysAgo(1), [330, 1]),
  ];
  const { overall, lifts } = ranks.computeStanding(profile, log);
  assert.equal(overall.rank.tier.name, 'Gold');
  assert.ok(overall.percentile > 45 && overall.percentile < 55, `got ${overall.percentile}`);
  for (const lift of ['bench', 'squat', 'deadlift']) assert.equal(lifts[lift].rank.tier.name, 'Gold');
});

test('the ladder never goes down as the score rises, and every boundary is consistent', () => {
  let previous = -1;
  for (let score = 0; score <= 600; score += 0.25) {
    const rank = ranks.rankFromScore(score);
    assert.ok(rank.rp >= previous);
    assert.ok(rank.progress >= 0 && rank.progress <= 1);
    previous = rank.rp;
  }
  ranks.TIERS.forEach((tier) => assert.equal(ranks.rankFromScore(tier.from).tier.name, tier.name));
  assert.equal(ranks.rankFromScore(429.9).nextLabel, 'Champion');
  assert.equal(ranks.rankFromScore(430).nextLabel, null);
});

test('no overall rank until all three lifts are logged; unticked sets do not count', () => {
  const log = [workout('bench', daysAgo(1), [200, 1]), workout('squat', daysAgo(1), [300, 1, 1, false])];
  const standing = ranks.computeStanding(profile, log);
  assert.equal(standing.overall, null);
  assert.deepEqual(standing.missing, ['squat', 'deadlift']);
  assert.ok(standing.lifts.bench.rank);
});

test('recent lifts win over old ones, but old ones still count if nothing is recent', () => {
  const old = workout('bench', daysAgo(200), [300, 1]);
  const recent = workout('bench', daysAgo(5), [200, 1]);
  assert.equal(inLb(ranks.bestOneRepMax([old, recent], 'bench')), 200);
  assert.equal(inLb(ranks.bestOneRepMax([old], 'bench')), 300);
});

test('progression: hit all reps adds weight, 5 lb upper body and 10 lb lower body', () => {
  const bench = progression.suggestNext([workout('bench', daysAgo(2), [135, 8, 8], [135, 8, 8])], 'bench', 'lb');
  assert.deepEqual([inLb(bench.weightKg), bench.reps, bench.sets], [140, 8, 2]);
  const squat = progression.suggestNext([workout('squat', daysAgo(2), [225, 5, 5])], 'squat', 'lb');
  assert.equal(inLb(squat.weightKg), 235);
});

test('progression: a miss repeats, a second miss drops about 10%', () => {
  const first = workout('bench', daysAgo(5), [185, 6, 8]);
  const second = workout('bench', daysAgo(2), [185, 5, 8]);
  const afterOne = progression.suggestNext([first], 'bench', 'lb');
  assert.deepEqual([inLb(afterOne.weightKg), afterOne.reps], [185, 8]);
  // Order in storage must not matter.
  assert.equal(inLb(progression.suggestNext([second, first], 'bench', 'lb').weightKg), 165);
});

test('progression: warm-up sets are ignored', () => {
  const next = progression.suggestNext(
    [workout('bench', daysAgo(1), [45, 10, 10], [95, 5, 8], [135, 8, 8], [135, 8, 8])], 'bench', 'lb');
  assert.deepEqual([inLb(next.weightKg), next.sets], [140, 2]);
});

test('progression: light lifts and bodyweight moves add reps first', () => {
  const raise = progression.suggestNext([workout('lateral-raise', daysAgo(1), [15, 10, 10])], 'lateral-raise', 'lb');
  assert.deepEqual([inLb(raise.weightKg), raise.reps], [15, 11]);
  const pull = progression.suggestNext([workout('pull-up', daysAgo(1), [0, 8, 8])], 'pull-up', 'lb');
  assert.deepEqual([pull.weightKg, pull.reps], [0, 9]);
});

test('kg users get 2.5 kg jumps and lb round trips do not lose a plate', () => {
  const log = [{ ...workout('bench', daysAgo(1)), exercises: [{ exerciseId: 'bench', sets: [{ weightKg: 60, reps: 8, targetReps: 8, done: true }] }] }];
  assert.equal(progression.suggestNext(log, 'bench', 'kg').weightKg, 62.5);
  for (let w = 5; w <= 700; w += 5) assert.equal(inLb(units.roundToPlates(lb(w), 'lb', 'down')), w);
});

test('AI plans: reckless weights are capped, unknown lifts start blank, bad ids are dropped', () => {
  const log = [workout('bench', daysAgo(2), [185, 5, 5])];
  const row = (exercise_id, weight, sets = 3, reps = 5) => ({ exercise_id, weight, sets, reps, note: 'n' });
  const plan = ai.applyPlan(
    { title: 'x', summary: 'y', exercises: [row('bench', 500, 99), row('squat', 400), row('nope', 10), row('bench', 135)] },
    profile, log);
  assert.equal(plan.exercises.length, 3);
  assert.ok(inLb(plan.exercises[0].sets[0].weightKg) <= 190, `got ${inLb(plan.exercises[0].sets[0].weightKg)}`);
  assert.equal(plan.exercises[0].sets.length, 6);
  assert.equal(plan.exercises[1].sets[0].weightKg, 0);
  assert.equal(inLb(plan.exercises[2].sets[0].weightKg), 135);
  assert.throws(() => ai.applyPlan({ title: 'x', summary: 'y', exercises: [] }, profile, log));
});

test('the automatic suggestion is never above the AI weight cap', () => {
  for (const id of ['bench', 'squat', 'lateral-raise']) {
    for (const w of [15, 45, 95, 135, 225, 405]) {
      for (const reps of [1, 3, 5, 8, 12]) {
        const log = [workout(id, daysAgo(1), [w, reps, reps])];
        const next = progression.suggestNext(log, id, 'lb');
        const cap = progression.weightCeiling(log, id, next.reps, 'lb');
        assert.ok(cap >= next.weightKg - 1e-6, `${id} ${w}x${reps}: suggests ${inLb(next.weightKg)}, cap ${inLb(cap)}`);
      }
    }
  }
});

test('sample data gives a full rank for any profile and can be told apart from real workouts', () => {
  for (const p of [profile, { ...profile, sex: 'female', weightKg: 60, unit: 'kg' }, { ...profile, weightKg: 120 }]) {
    const sample = demo.makeDemoWorkouts(p);
    assert.equal(sample.length, 14);
    assert.ok(sample.every(demo.isDemoWorkout));
    assert.ok(sample.every((w) => new Date(w.date).getTime() < Date.now()));
    const standing = ranks.computeStanding(p, sample);
    assert.ok(standing.overall, 'expected an overall rank');
    assert.ok(['Silver', 'Gold', 'Platinum'].includes(standing.overall.rank.tier.name), standing.overall.rank.label);
    assert.ok(progression.suggestNext(sample, 'bench', p.unit));
  }
  assert.equal(demo.isDemoWorkout(workout('bench', daysAgo(1), [100, 5])), false);
});

test('backup: a round trip keeps everything; the API key is never in it', () => {
  const data = {
    profile,
    workouts: demo.makeDemoWorkouts(profile),
    bodyweights: [{ date: new Date().toISOString(), weightKg: 80 }],
    customExercises: [],
    program: null,
  };
  const text = backup.makeBackup(data);
  assert.deepEqual(Object.keys(JSON.parse(text)).sort(), ['app', 'bodyweights', 'customExercises', 'exportedAt', 'profile', 'program', 'version', 'workouts']);
  const restored = backup.readBackup(text);
  assert.deepEqual(restored.profile, data.profile);
  assert.deepEqual(restored.workouts, data.workouts);
  assert.deepEqual(restored.bodyweights, data.bodyweights);
  assert.equal(restored.skipped, 0);
  assert.match(backup.backupFileName(new Date(2026, 0, 5)), /^LiftRank-backup-2026-01-05\.json$/);
});

test('backup: bad files get a clear message, damaged workouts are skipped', () => {
  assert.throws(() => backup.readBackup('not json'), /not a LiftRank backup/);
  assert.throws(() => backup.readBackup('{"app":"Other"}'), /not a LiftRank backup/);
  assert.throws(() => backup.readBackup(JSON.stringify({ app: 'LiftRank', version: 99 })), /newer version/);
  assert.throws(() => backup.readBackup(JSON.stringify({ app: 'LiftRank', version: 1, profile: { sex: 'x' } })), /damaged/);
  const good = workout('bench', daysAgo(1), [100, 5]);
  const result = backup.readBackup(JSON.stringify({
    app: 'LiftRank', version: 1, profile,
    workouts: [good, { id: 'x' }, { ...good, id: 'y', exercises: [{ exerciseId: 'moon-press', sets: [] }] }],
  }));
  assert.equal(result.workouts.length, 1);
  assert.equal(result.skipped, 2);
  assert.deepEqual(result.bodyweights, []);
});

test('plates: standard loads, the empty bar, and odd weights', () => {
  assert.deepEqual(plates.platesPerSide(lb(225), 'lb'), { perSide: [45, 45], leftover: 0 });
  assert.deepEqual(plates.platesPerSide(lb(185), 'lb'), { perSide: [45, 25], leftover: 0 });
  assert.deepEqual(plates.platesPerSide(lb(140), 'lb'), { perSide: [45, 2.5], leftover: 0 });
  assert.equal(plates.platesPerSide(lb(45), 'lb'), null);
  assert.deepEqual(plates.platesPerSide(100, 'kg'), { perSide: [25, 15], leftover: 0 });
  assert.deepEqual(plates.platesPerSide(lb(136), 'lb'), { perSide: [45], leftover: 0.5 });
});

test('rest: longer for heavy lifts, clock format', () => {
  // Barbell lifts get the longer rest from Settings, everything else the shorter one.
  assert.equal(rest.restSecondsFor('squat'), 180);
  assert.equal(rest.restSecondsFor('bench'), 180);
  assert.equal(rest.restSecondsFor('lateral-raise'), 90);
  assert.equal(rest.formatClock(90), '1:30');
  assert.equal(rest.formatClock(4.2), '0:05');
  assert.equal(rest.formatClock(-3), '0:00');
});

test('body weight: one entry per day, kept in date order', () => {
  const day = (d, h) => new Date(2026, 11, d, h);
  let entries = bodyweight.logWeight([], 80, day(10, 8));
  entries = bodyweight.logWeight(entries, 79, day(12, 7));
  entries = bodyweight.logWeight(entries, 78.5, day(12, 21));
  assert.deepEqual(entries.map((e) => e.weightKg), [80, 78.5]);
  assert.equal(new Date(entries[1].date).getHours(), 12);
});

test('records: heavier weight, more reps at a weight, bodyweight reps; first time is not a record', () => {
  const log = [
    workout('bench', daysAgo(9), [185, 5]),
    workout('bench', daysAgo(7), [185, 7]),
    workout('bench', daysAgo(5), [195, 3]),
    workout('bench', daysAgo(3), [185, 5]),
    workout('pull-up', daysAgo(8), [0, 8]),
    workout('pull-up', daysAgo(2), [0, 10]),
  ];
  const found = gamify.recordsByWorkout(log);
  assert.deepEqual(found.get(log[0].id), []);
  assert.equal(found.get(log[1].id)[0].kind, 'e1rm');
  assert.equal(found.get(log[2].id)[0].kind, 'weight');
  assert.equal(inLb(found.get(log[2].id)[0].previous), 185);
  assert.deepEqual(found.get(log[3].id), []);
  assert.deepEqual(found.get(log[5].id)[0], { exerciseId: 'pull-up', kind: 'reps', value: 10, previous: 8 });
  const best = gamify.exerciseRecords(log, 'bench');
  assert.equal(inLb(best.heaviestKg), 195);
  assert.equal(best.mostReps, 7);
});

test('streak: weeks in a row; a week in progress does not break it', () => {
  const now = new Date(2026, 11, 16, 12); // a Wednesday
  const at = (y, m, d) => new Date(y, m, d, 18).toISOString();
  const log = [at(2026, 10, 24), at(2026, 11, 1), at(2026, 11, 3), at(2026, 11, 9)].map((d) => workout('bench', d, [100, 5]));
  assert.deepEqual(gamify.weeklyStreak(log, now), { current: 3, best: 3, trainedThisWeek: false });
  const withThisWeek = [...log, workout('bench', at(2026, 11, 14), [100, 5])];
  assert.equal(gamify.weeklyStreak(withThisWeek, now).current, 4);
  assert.equal(gamify.weeklyStreak(log, new Date(2026, 11, 23)).current, 0);
  assert.equal(gamify.weekStart(new Date(2026, 11, 20, 23)).getDate(), 14); // Sunday belongs to the week before
});

test('levels: each level costs 250 XP more than the last', () => {
  assert.equal(gamify.levelFromXp(0).level, 1);
  assert.equal(gamify.levelFromXp(249).level, 1);
  assert.deepEqual(gamify.levelFromXp(250), { level: 2, xp: 250, into: 0, size: 500 });
  assert.equal(gamify.levelFromXp(750).level, 3);
});

test('quests: three different ones each week, the same every time', () => {
  for (let week = 0; week < 60; week++) {
    const ids = gamify.questIdsForWeek(week);
    assert.equal(new Set(ids).size, 3);
    assert.deepEqual(gamify.questIdsForWeek(week), ids);
  }
  const seen = new Set(Array.from({ length: 60 }, (_, w) => gamify.questIdsForWeek(w)).flat());
  assert.equal(seen.size, 6);
});

test('progress: XP, badges and rank history come from the log alone', () => {
  const empty = gamify.computeProgress(profile, []);
  assert.equal(empty.level.xp, 0);
  assert.ok(empty.achievements.every((a) => a.earnedAt === null));
  assert.equal(new Set(empty.achievements.map((a) => a.id)).size, empty.achievements.length);

  const log = demo.makeDemoWorkouts(profile);
  const full = gamify.computeProgress(profile, log);
  const earned = (id) => full.achievements.find((a) => a.id === id).earnedAt !== null;
  assert.ok(earned('first-workout') && earned('workouts-10') && earned('first-record') && earned('streak-4'));
  assert.ok(!earned('workouts-50'));
  assert.ok(earned('bench-1') && !earned('bench-3'));
  assert.ok(full.level.level >= 5, `level ${full.level.level}`);
  assert.ok(full.ranks.length > 0 && full.ranks.every((p, i, a) => i === 0 || p.date >= a[i - 1].date));
  assert.equal(full.ranks.at(-1).rp, ranks.computeStanding(profile, log, new Date(full.ranks.at(-1).date).getTime()).overall.rank.rp);

  // Gains for one new workout: base XP, sets and the record it sets.
  const next = workout('bench', new Date().toISOString(), [400, 1]);
  const gains = gamify.gainsFrom(full, gamify.computeProgress(profile, [...log, next]), next.id);
  assert.equal(gains.records.length, 1);
  assert.ok(gains.xp >= gamify.XP.workout + gamify.XP.set + gamify.XP.record);
  assert.ok(gains.achievements.some((a) => a.id === 'bench-3'));
});

test('effort: easy takes a bigger jump, hard repeats once, all-out always repeats', () => {
  const next = (...log) => progression.suggestNext(log, 'bench', 'lb');
  const base = (n, e) => felt(workout('bench', daysAgo(n), [185, 5, 5], [185, 5, 5]), e);
  assert.equal(inLb(next(base(2, 'good')).weightKg), 190);
  assert.equal(inLb(next(base(2, 'easy')).weightKg), 195);
  assert.equal(inLb(next(base(2, 'hard')).weightKg), 185);
  assert.equal(inLb(next(base(4, 'hard'), base(2, 'hard')).weightKg), 190);
  assert.equal(inLb(next(base(4, 'max'), base(2, 'max')).weightKg), 185);
  // A miss is still a miss, however it felt.
  assert.equal(inLb(next(felt(workout('bench', daysAgo(2), [185, 3, 5]), 'easy')).weightKg), 185);
  const pull = (e) => progression.suggestNext([felt(workout('pull-up', daysAgo(1), [0, 8, 8]), e)], 'pull-up', 'lb');
  assert.equal(pull('easy').reps, 10);
  assert.equal(pull('hard').reps, 8);
});

test('warm-ups: ramp up from the empty bar and never count as working sets', () => {
  const sets = warmup.warmupSets(lb(225), exercises.getExercise('bench'), 'lb');
  assert.deepEqual(sets.map((s) => [inLb(s.weightKg), s.reps]), [[45, 10], [90, 5], [135, 3], [180, 2]]);
  assert.ok(sets.every((s) => s.warmup && !s.done));
  // Too light for a ramp: just the empty bar, and nothing at all when the work is the empty bar.
  assert.deepEqual(warmup.warmupSets(lb(55), exercises.getExercise('bench'), 'lb').map((s) => inLb(s.weightKg)), [45]);
  assert.deepEqual(warmup.warmupSets(lb(45), exercises.getExercise('bench'), 'lb'), []);
  assert.deepEqual(warmup.warmupSets(lb(10), exercises.getExercise('db-curl'), 'lb').map((s) => inLb(s.weightKg)), [5]);
  assert.deepEqual(warmup.warmupSets(lb(40), exercises.getExercise('db-curl'), 'lb').map((s) => inLb(s.weightKg)), [20, 30]);
  assert.deepEqual(warmup.warmupSets(0, exercises.getExercise('pull-up'), 'lb'), []);

  // Logged warm-ups change nothing: no extra XP, no effect on the next suggestion.
  const plain = workout('bench', daysAgo(2), [185, 5, 5], [185, 5, 5]);
  const warmed = { ...plain, exercises: [{ ...plain.exercises[0], sets: [...warmup.warmupSets(lb(185), exercises.getExercise('bench'), 'lb').map((s) => ({ ...s, done: true })), ...plain.exercises[0].sets] }] };
  assert.deepEqual(progression.suggestNext([warmed], 'bench', 'lb'), progression.suggestNext([plain], 'bench', 'lb'));
  assert.equal(gamify.computeProgress(profile, [warmed]).level.xp, gamify.computeProgress(profile, [plain]).level.xp);
});

test('custom exercises: validated, usable everywhere, kept in backups', () => {
  assert.throws(() => exercises.makeCustomExercise(' ', 'Legs', 'machine'), /name/);
  assert.throws(() => exercises.makeCustomExercise('bench press', 'Chest', 'barbell'), /already/);
  const hack = exercises.makeCustomExercise('Hack Squat', 'Legs', 'machine', 1000);
  assert.match(hack.id, /^custom-hack-squat-/);
  assert.equal(exercises.isKnownExercise(hack.id), false);
  exercises.setCustomExercises([hack]);
  try {
    assert.equal(exercises.getExercise(hack.id).name, 'Hack Squat');
    assert.ok(exercises.allExercises().some((e) => e.id === hack.id));
    const log = [workout(hack.id, daysAgo(3), [200, 10, 10])];
    assert.equal(inLb(progression.suggestNext(log, hack.id, 'lb').weightKg), 205);
    const text = backup.makeBackup({ profile, workouts: log, bodyweights: [], customExercises: [hack], program: null });
    const restored = backup.readBackup(text);
    assert.equal(restored.workouts.length, 1);
    assert.deepEqual(restored.customExercises.map((e) => e.name), ['Hack Squat']);
    // A backup that lacks the exercise skips workouts using it, even if this phone knows it.
    const without = JSON.parse(text);
    delete without.customExercises;
    assert.equal(backup.readBackup(JSON.stringify(without)).skipped, 1);
  } finally {
    exercises.setCustomExercises([]);
  }
  assert.equal(exercises.getExercise(hack.id).name, 'Removed exercise');
});

test('muscle balance: working sets per group this week and the 4 weeks before', () => {
  const now = new Date(2026, 11, 16, 12);
  const at = (m, d) => new Date(2026, m, d, 18).toISOString();
  const log = [
    workout('bench', at(11, 14), [185, 5], [185, 5], [185, 5]),
    workout('squat', at(11, 15), [225, 5], [95, 5, undefined, false]),
    workout('squat', at(11, 8), [225, 5], [225, 5]),
    workout('squat', at(10, 1), [225, 5]),
  ];
  const balance = gamify.muscleBalance(log, now);
  const of = (g) => balance.find((b) => b.group === g);
  assert.deepEqual(of('Chest'), { group: 'Chest', thisWeek: 3, average: 0 });
  assert.deepEqual(of('Legs'), { group: 'Legs', thisWeek: 1, average: 0.5 });
  assert.equal(balance.length, 6);
});

test('settings: small plates halve the step, the bar and plates follow the lifter', () => {
  try {
    settings.applySettings({ ...settings.DEFAULT_SETTINGS, smallSteps: true, bar: { lb: 35, kg: 20 }, plates: { lb: [25, 10, 2.5], kg: [20] } });
    assert.equal(units.plateStep('lb'), 2.5);
    assert.equal(inLb(units.roundToPlates(lb(137.4), 'lb')), 137.5);
    assert.equal(inLb(progression.suggestNext([workout('bench', daysAgo(3), [135, 5, 5])], 'bench', 'lb').weightKg), 137.5);
    assert.deepEqual(plates.platesPerSide(lb(105), 'lb'), { perSide: [25, 10], leftover: 0 });
    assert.equal(rest.restSecondsFor('bench'), settings.DEFAULT_SETTINGS.restBig);
  } finally {
    settings.applySettings(settings.DEFAULT_SETTINGS);
  }
  assert.equal(units.plateStep('lb'), 5);

  // Anything odd in stored settings falls back to the default.
  const read = settings.readSettings({ smallSteps: 'yes', bar: { lb: 50 }, plates: { lb: [45, 7] }, restBig: 240, haptics: false });
  assert.equal(read.smallSteps, false);
  assert.equal(read.bar.lb, 45);
  assert.deepEqual(read.plates.lb, [45]);
  assert.equal(read.restBig, 240);
  assert.equal(read.haptics, false);
  assert.deepEqual(settings.readSettings(null), settings.DEFAULT_SETTINGS);

  // Auto warm-ups go on the first barbell lift that has a weight, once.
  const planned = [
    { exerciseId: 'pull-up', sets: [{ weightKg: 0, reps: 8, done: false }] },
    { exerciseId: 'squat', sets: [{ weightKg: lb(225), reps: 5, done: false }] },
    { exerciseId: 'bench', sets: [{ weightKg: lb(185), reps: 5, done: false }] },
  ];
  const warmed = warmup.withAutoWarmups(planned, 'lb');
  assert.ok(warmed[1].sets[0].warmup);
  assert.equal(warmed[2].sets.length, 1);
  assert.deepEqual(warmup.withAutoWarmups(warmed, 'lb')[2], warmed[2]);
});

test('ask coach: each question carries the latest sets, and earlier turns replay unchanged', () => {
  const now = workout('bench', daysAgo(0), [185, 5, 5, true], [185, 5, 5, false]);
  const before = workout('bench', daysAgo(4), [180, 5, 5], [180, 5, 5]);
  const snap = JSON.parse(coachChat.workoutSnapshot(now, profile, [before], 'bench'));
  assert.equal(snap.asking_about, 'Bench Press');
  assert.match(snap.workout_so_far[0].sets, /^185x5 done, 185x5$/);
  assert.equal(snap.recent_history[0].last_sessions[0].sets, '180x5 done, 180x5 done');
  const turn = coachChat.questionTurn('  Is my grip ok? ', '{}');
  assert.equal(turn.role, 'user');
  assert.ok(turn.content.endsWith('\n\nIs my grip ok?'));
  assert.equal(coachChat.suggestedQuestions('bench').length, 3);
});

test('programs: the AI answer is cleaned, ordered and checked', () => {
  const ex = (id, percent = 0, sets = 3, reps = 5) => ({ exercise_id: id, sets, reps, percent_1rm: percent, note: 'n' });
  const p = program.applyProgram({
    name: 'Bench block', summary: 's', weeks: 2, days_per_week: 2,
    sessions: [
      { week: 2, day: 1, title: 'Heavy', exercises: [ex('bench', 85)] },
      { week: 1, day: 2, title: 'Volume', exercises: [ex('bench', 72, 9, 40), ex('moon-press')] },
      { week: 1, day: 1, title: 'Heavy', exercises: [ex('bench', 80)] },
      { week: 1, day: 1, title: 'Duplicate', exercises: [ex('squat', 80)] },
      { week: 3, day: 1, title: 'Out of range', exercises: [ex('bench', 90)] },
      { week: 2, day: 2, title: 'Empty', exercises: [ex('moon-press')] },
    ],
  }, new Date(2026, 0, 1));
  assert.deepEqual(p.sessions.map((s) => s.key), ['w1d1', 'w1d2', 'w2d1']);
  assert.equal(p.sessions[0].title, 'Heavy');
  assert.deepEqual(p.sessions[1].exercises, [{ exerciseId: 'bench', sets: 6, reps: 30, percent: 72, note: 'n' }]);
  assert.throws(() => program.applyProgram({ weeks: 1, days_per_week: 1, sessions: [] }), /empty program/);
  assert.equal(program.nextSession(p).key, 'w1d1');
  assert.equal(program.nextSession({ ...p, done: { w1d1: 'x', w1d2: 'skipped' } }).key, 'w2d1');
  assert.equal(program.nextSession({ ...p, done: { w1d1: 'x', w1d2: 'x', w2d1: 'x' } }), null);
  assert.deepEqual(program.readProgram(JSON.parse(JSON.stringify(p))), p);
  assert.equal(program.readProgram({ id: 'x', sessions: [] }), null);
});

test('programs: weights come from the lifter history at the moment a session starts', () => {
  const log = [workout('bench', daysAgo(3), [200, 5, 5], [200, 5, 5])]; // e1RM ~233 lb
  const session = {
    key: 'w1d1', week: 1, day: 1, title: 't',
    exercises: [
      { exerciseId: 'bench', sets: 3, reps: 5, percent: 85, note: '' },
      { exerciseId: 'bench', sets: 3, reps: 3, percent: 100, note: '' },
      { exerciseId: 'squat', sets: 3, reps: 5, percent: 80, note: '' },
      { exerciseId: 'pull-up', sets: 3, reps: 8, percent: 0, note: '' },
    ],
  };
  const [pct, capped, fresh, pull] = program.sessionExercises(session, log, 'lb');
  assert.equal(inLb(pct.sets[0].weightKg), 200); // 85% of 233
  assert.match(pct.note, /85% of your estimated max/);
  assert.ok(inLb(capped.sets[0].weightKg) <= 225, `capped at ${inLb(capped.sets[0].weightKg)}`); // 100% is capped by history
  assert.equal(fresh.sets[0].weightKg, 0);
  assert.equal(fresh.sets[0].targetReps, undefined);
  assert.equal(pull.sets[0].targetReps, 8);
  assert.equal(pct.sets.length, 3);
});

test('recap: prompt has the session, the previous one and the records; answers are cleaned', () => {
  const before = workout('bench', daysAgo(5), [185, 5, 5]);
  const today = felt(workout('bench', daysAgo(0), [195, 5, 5]), 'hard');
  const all = [before, today];
  const standing = ranks.computeStanding(profile, all);
  const records = gamify.recordsByWorkout(all).get(today.id);
  const data = JSON.parse(recap.buildRecapPrompt(today, profile, all, standing, standing, records));
  assert.equal(data.exercises[0].felt, 'hard');
  assert.equal(data.exercises[0].previous_session.sets[0].weight, 185);
  assert.equal(data.exercises[0].working_sets[0].weight, 195);
  assert.equal(data.personal_records[0].kind, 'heaviest weight');
  assert.equal(data.personal_records[0].before, 185);

  const clean = recap.applyRecap({ headline: '  Strong day ', points: ['a', '', 'b', 'c', 'd', 'e'], next_time: 'n' });
  assert.deepEqual(clean, { headline: 'Strong day', points: ['a', 'b', 'c', 'd'], nextTime: 'n' });
  assert.throws(() => recap.applyRecap({ headline: '', points: [], next_time: '' }), /empty recap/);
  assert.deepEqual(recap.readRecap(clean), clean);
  assert.equal(recap.readRecap({ headline: 'x' }), null);
});

test('the AI prompt contains history and is valid JSON plus the request', () => {
  const text = ai.buildPrompt(' legs please ', profile, [workout('squat', daysAgo(2), [225, 5, 5])]);
  const [json, request] = text.split('\n\n');
  assert.equal(request, 'My request: legs please');
  const data = JSON.parse(json);
  assert.equal(data.history[0].app_suggestion.weight, 235);
  assert.equal(data.history[0].recent_sessions[0].sets[0].weight, 225);
});
