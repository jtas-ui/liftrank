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
  };
  const text = backup.makeBackup(data);
  assert.deepEqual(Object.keys(JSON.parse(text)).sort(), ['app', 'bodyweights', 'exportedAt', 'profile', 'version', 'workouts']);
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
  assert.equal(rest.restSecondsFor('squat'), 180);
  assert.equal(rest.restSecondsFor('bench'), 150);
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

test('the AI prompt contains history and is valid JSON plus the request', () => {
  const text = ai.buildPrompt(' legs please ', profile, [workout('squat', daysAgo(2), [225, 5, 5])]);
  const [json, request] = text.split('\n\n');
  assert.equal(request, 'My request: legs please');
  const data = JSON.parse(json);
  assert.equal(data.history[0].app_suggestion.weight, 235);
  assert.equal(data.history[0].recent_sessions[0].sets[0].weight, 225);
});
