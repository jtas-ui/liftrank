import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { makeBackup, readBackup } from './src/backup';
import { pickBackupFile, shareBackupFile } from './src/backupFile';
import { logWeight } from './src/bodyweight';
import { Confetti } from './src/Confetti';
import { isDemoWorkout, makeDemoWorkouts } from './src/demo';
import { type Exercise, getExercise, setCustomExercises } from './src/exercises';
import { generateRecap } from './src/coach';
import { computeProgress, gainsFrom, type Gains, recordsByWorkout, recordText } from './src/gamify';
import type { Program } from './src/program';
import { celebrate, tap } from './src/haptics';
import { computeStanding, type Standing } from './src/ranks';
import { RankBadge } from './src/RankBadge';
import { restSecondsFor } from './src/rest';
import { cancelRestAlert, scheduleRestAlert } from './src/restAlert';
import { RestTimerBar, type RestState } from './src/RestTimer';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { ProgressScreen } from './src/screens/ProgressScreen';
import { RankScreen } from './src/screens/RankScreen';
import { RecapView, TrainScreen } from './src/screens/TrainScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { applySettings, DEFAULT_SETTINGS, type Settings } from './src/settings';
import { withAutoWarmups } from './src/warmup';
import type { CoachMessage } from './src/coachChat';
import * as storage from './src/storage';
import type { BodyweightEntry, Profile, Unit, Workout, WorkoutRecap } from './src/types';
import { Body, Button, colors } from './src/ui';
import { formatNumber, formatWeight, toUnit } from './src/units';

const TABS = ['Rank', 'Train', 'Progress', 'Profile'] as const;
type Tab = (typeof TABS)[number];

interface Result {
  workoutId: string;
  before: Standing;
  after: Standing;
  gains: Gains;
  unit: Unit;
}

export default function App() {
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<Tab>('Rank');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [draft, setDraft] = useState<storage.Draft | null>(null);
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [bodyweights, setBodyweights] = useState<BodyweightEntry[]>([]);
  const [rest, setRest] = useState<RestState | null>(null);
  const [customList, setCustomList] = useState<Exercise[]>([]);
  const [program, setProgram] = useState<Program | null>(null);
  const [appSettings, setAppSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  /** The Ask coach chat, which only lasts for the workout it belongs to. */
  const [coachChat, setCoachChat] = useState<{ workoutId: string; messages: CoachMessage[] } | null>(null);

  useEffect(() => {
    (async () => {
      const data = await storage.loadAll();
      applySettings(data.settings);
      setAppSettings(data.settings);
      setProfile(data.profile);
      setWorkouts(data.workouts);
      setDraft(data.draft);
      setBodyweights(data.bodyweights);
      setCustomExercises(data.customExercises);
      setCustomList(data.customExercises);
      setProgram(data.program);
      // A keychain problem should only switch off AI workouts, never block the app.
      setApiKey(await storage.loadApiKey().catch(() => null));
      setLoaded(true);
    })().catch(() => {
      setSaveFailed(true);
      setLoaded(true);
    });
  }, []);

  const standing = useMemo(() => (profile ? computeStanding(profile, workouts) : null), [profile, workouts]);
  const progress = useMemo(() => (profile ? computeProgress(profile, workouts) : null), [profile, workouts]);
  const hasSampleData = workouts.some(isDemoWorkout);

  const persist = (save: Promise<void>) => {
    save.then(() => setSaveFailed(false)).catch(() => setSaveFailed(true));
  };
  const changeDraft = (next: storage.Draft | null) => {
    // A brand-new workout gets warm-ups on its first barbell lift when that setting is on.
    if (!draft && next && profile && appSettings.autoWarmups) {
      next = { ...next, workout: { ...next.workout, exercises: withAutoWarmups(next.workout.exercises, profile.unit) } };
    }
    setDraft(next);
    persist(storage.saveDraft(next));
  };
  const changeSettings = (next: Settings) => {
    applySettings(next);
    setAppSettings(next);
    persist(storage.saveSettings(next));
  };
  const openSettings = () => {
    setTab('Profile');
    setSettingsOpen(true);
  };
  const deleteEverything = async () => {
    await storage.deleteEverything();
    stopRest();
    applySettings(DEFAULT_SETTINGS);
    setCustomExercises([]);
    setAppSettings(DEFAULT_SETTINGS);
    setCustomList([]);
    setProgram(null);
    setBodyweights([]);
    setWorkouts([]);
    setDraft(null);
    setCoachChat(null);
    setApiKey(null);
    setSettingsOpen(false);
    setTab('Rank');
    setProfile(null);
  };
  const changeWorkouts = (next: Workout[]) => {
    setWorkouts(next);
    persist(storage.saveWorkouts(next));
  };

  const changeProgram = (next: Program | null) => {
    setProgram(next);
    persist(storage.saveProgram(next));
  };

  /** Asks the AI coach to review a saved workout, and keeps the recap with it. */
  const requestRecap = async (workoutId: string) => {
    if (!profile || !apiKey) return;
    const index = workouts.findIndex((w) => w.id === workoutId);
    if (index < 0) return;
    const workout = workouts[index];
    const when = new Date(workout.date).getTime();
    const upTo = workouts.filter((w) => w.date <= workout.date);
    const recap = await generateRecap(
      workout,
      profile,
      upTo,
      computeStanding(profile, upTo.filter((w) => w.id !== workoutId), when),
      computeStanding(profile, upTo, when),
      recordsByWorkout(workouts).get(workoutId) ?? [],
      apiKey,
      Platform.OS === 'web',
    );
    // Read the latest list: other changes may have landed while the AI was writing.
    setWorkouts((current) => {
      const next = current.map((w) => (w.id === workoutId ? { ...w, recap } : w));
      persist(storage.saveWorkouts(next));
      return next;
    });
  };

  const changeCustomExercises = (next: Exercise[]) => {
    setCustomExercises(next);
    setCustomList(next);
    persist(storage.saveCustomExercises(next));
  };

  /** Saves the profile, and logs the weight on the graph when it changed. */
  const changeProfile = (next: Profile) => {
    setProfile(next);
    persist(storage.saveProfile(next));
    if (!profile || Math.abs(profile.weightKg - next.weightKg) > 0.01) {
      const entries = logWeight(bodyweights, next.weightKg);
      setBodyweights(entries);
      persist(storage.saveBodyweights(entries));
    }
  };

  const stopRest = () => {
    if (rest) cancelRestAlert(rest.alertId);
    setRest(null);
  };
  const startRest = async (seconds: number) => {
    if (rest) cancelRestAlert(rest.alertId);
    const endsAt = Date.now() + seconds * 1000;
    setRest({ endsAt, alertId: null });
    const alertId = await scheduleRestAlert(seconds);
    // Ignore the id if the timer was changed while asking for permission.
    setRest((current) => {
      if (current?.endsAt === endsAt) return { endsAt, alertId };
      cancelRestAlert(alertId);
      return current;
    });
  };
  const addRest = (seconds: number) => {
    if (rest) startRest((rest.endsAt - Date.now()) / 1000 + seconds);
  };

  const exportBackup = async () => {
    if (!profile) return;
    await shareBackupFile(
      makeBackup({ profile, workouts, bodyweights, customExercises: customList, program, settings: appSettings }),
    );
  };
  const restoreBackup = async (): Promise<string | null> => {
    const text = await pickBackupFile();
    if (text === null) return null;
    const data = readBackup(text);
    stopRest();
    setCustomExercises(data.customExercises);
    setCustomList(data.customExercises);
    setProfile(data.profile);
    setWorkouts(data.workouts);
    setBodyweights(data.bodyweights);
    setProgram(data.program);
    const restored = data.settings ?? DEFAULT_SETTINGS;
    applySettings(restored);
    setAppSettings(restored);
    setDraft(null);
    await Promise.all([
      storage.saveSettings(restored),
      storage.saveCustomExercises(data.customExercises),
      storage.saveProgram(data.program),
      storage.saveProfile(data.profile),
      storage.saveWorkouts(data.workouts),
      storage.saveBodyweights(data.bodyweights),
      storage.saveDraft(null),
    ]);
    const skipped = data.skipped ? ` ${data.skipped} damaged workouts were skipped.` : '';
    return `Restored ${data.workouts.length} workouts.${skipped}`;
  };

  const finishWorkout = () => {
    if (!draft || !profile || !standing || !progress) return;
    const exercises = draft.workout.exercises
      .map((e) => ({
        exerciseId: e.exerciseId,
        sets: e.sets.filter((s) => s.done && s.reps > 0),
        ...(e.effort ? { effort: e.effort } : {}),
      }))
      .filter((e) => e.sets.some((s) => !s.warmup));
    if (!exercises.length) return;
    const finished = { ...draft.workout, date: new Date().toISOString(), exercises };
    const next = [...workouts, finished];
    setWorkouts(next);
    setDraft(null);
    stopRest();
    // Save the workout first, so a crash in between can never lose it.
    persist(storage.saveWorkouts(next).then(() => storage.saveDraft(null)));
    const session = draft.programSession;
    if (program && session && program.sessions.some((s) => s.key === session)) {
      changeProgram({ ...program, done: { ...program.done, [session]: finished.id } });
    }
    setResult({
      workoutId: finished.id,
      before: standing,
      after: computeStanding(profile, next),
      gains: gainsFrom(progress, computeProgress(profile, next), finished.id),
      unit: profile.unit,
    });
  };

  if (!loaded) return <View style={styles.screen} />;

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <SafeAreaView style={styles.screen} edges={['top', 'left', 'right', 'bottom']}>
        <ScrollView
          key={tab}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
        >
          {saveFailed && <Body>Your data could not be saved or loaded. Restart the app before logging more.</Body>}
          {hasSampleData && tab !== 'Profile' && (
            <Pressable accessibilityRole="button" onPress={openSettings} style={styles.sampleBanner}>
              <Text style={styles.sampleText}>Showing sample workouts. Remove them in Settings.</Text>
            </Pressable>
          )}
          {profile && standing && tab === 'Profile' && settingsOpen ? (
            <SettingsScreen
              unit={profile.unit}
              settings={appSettings}
              onSettings={changeSettings}
              onUnit={(unit) => changeProfile({ ...profile, unit })}
              hasApiKey={!!apiKey}
              onSaveApiKey={async (key) => {
                await storage.saveApiKey(key);
                setApiKey(key);
              }}
              workoutCount={workouts.filter((w) => !isDemoWorkout(w)).length}
              onExport={exportBackup}
              onRestore={restoreBackup}
              customExercises={customList}
              workouts={workouts}
              onRemoveCustomExercise={(id) => changeCustomExercises(customList.filter((e) => e.id !== id))}
              hasSampleData={hasSampleData}
              onLoadSampleData={() => {
                changeWorkouts([...makeDemoWorkouts(profile), ...workouts]);
                setSettingsOpen(false);
                setTab('Rank');
              }}
              onRemoveSampleData={() => changeWorkouts(workouts.filter((w) => !isDemoWorkout(w)))}
              onDeleteAll={deleteEverything}
              onBack={() => setSettingsOpen(false)}
            />
          ) : !profile || !standing || tab === 'Profile' ? (
            <ProfileScreen
              key={profile ? 'edit' : 'setup'}
              profile={profile}
              onSave={changeProfile}
              onRestore={restoreBackup}
              onOpenSettings={() => setSettingsOpen(true)}
            />
          ) : tab === 'Rank' ? (
            <RankScreen standing={standing} progress={progress!} unit={profile.unit} onTrain={() => setTab('Train')} />
          ) : tab === 'Train' ? (
            <TrainScreen
              profile={profile}
              workouts={workouts}
              draft={draft}
              apiKey={apiKey}
              onDraft={changeDraft}
              onFinish={finishWorkout}
              onDelete={(id) => changeWorkouts(workouts.filter((w) => w.id !== id))}
              onOpenProfile={openSettings}
              onCreateExercise={(exercise) => changeCustomExercises([...customList, exercise])}
              program={program}
              onProgram={changeProgram}
              onRecap={requestRecap}
              coachMessages={coachChat && draft && coachChat.workoutId === draft.workout.id ? coachChat.messages : []}
              onCoachMessages={(messages) => draft && setCoachChat({ workoutId: draft.workout.id, messages })}
              onSetDone={(exerciseId) => {
                tap();
                if (appSettings.restTimer) startRest(restSecondsFor(exerciseId));
              }}
            />
          ) : (
            <ProgressScreen
              workouts={workouts}
              unit={profile.unit}
              bodyweights={bodyweights}
              currentWeightKg={profile.weightKg}
              onLogWeight={(weightKg) => changeProfile({ ...profile, weightKg })}
            />
          )}
        </ScrollView>

        {rest && <RestTimerBar rest={rest} onAdd={addRest} onSkip={stopRest} onDone={() => setRest(null)} />}

        {profile && (
          <View style={styles.tabs} accessibilityRole="tablist">
            {TABS.map((name) => (
              <Pressable
                key={name}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === name }}
                onPress={() => {
                  setTab(name);
                  setSettingsOpen(false);
                }}
                style={styles.tab}
              >
                <View style={[styles.tabMark, tab === name && { backgroundColor: colors.accent }]} />
                <Text style={[styles.tabText, tab === name && { color: colors.text }]}>
                  {name === 'Train' && draft ? 'Training' : name}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </SafeAreaView>

      {result && (
        <ResultModal
          result={result}
          recap={workouts.find((w) => w.id === result.workoutId)?.recap}
          onRecap={apiKey ? () => requestRecap(result.workoutId) : null}
          autoRecap={appSettings.autoRecap}
          confetti={appSettings.confetti}
          onClose={() => {
            setResult(null);
            setTab('Rank');
          }}
        />
      )}
    </SafeAreaProvider>
  );
}


function ResultModal({ result, recap, onRecap, autoRecap, confetti, onClose }: {
  result: Result;
  recap?: WorkoutRecap;
  onRecap: (() => Promise<void>) | null;
  autoRecap: boolean;
  confetti: boolean;
  onClose: () => void;
}) {
  const before = result.before.overall?.rank ?? null;
  const after = result.after.overall?.rank ?? null;
  const gained = after && before ? after.rp - before.rp : 0;
  const { gains, unit } = result;
  const rankedUp = !!after && (!before || after.label !== before.label);
  const party = rankedUp || gains.records.length > 0 || gains.levelUp !== null || gains.achievements.length > 0;

  useEffect(() => {
    if (party) celebrate();
  }, []);

  let headline = 'Workout saved';
  let detail = 'Log all three ranked lifts to get your rank.';
  if (after && !before) {
    headline = `You placed ${after.label}`;
    detail = `${after.rp.toLocaleString('en-US')} RP to start. Now climb.`;
  } else if (after && before && after.rp > before.rp) {
    headline = after.label !== before.label ? `Ranked up to ${after.label}` : `+${gained} RP`;
    detail = after.label !== before.label ? `+${gained} RP from this workout.` : `${after.rp.toLocaleString('en-US')} RP, ${after.label}.`;
  } else if (after) {
    detail = `${after.label}, ${after.rp.toLocaleString('en-US')} RP. Beat your best sets to earn more.`;
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <ScrollView style={{ width: '100%', maxWidth: 400, flexGrow: 0 }} contentContainerStyle={styles.dialog}>
          <RankBadge rank={after} size={120} />
          <Text style={styles.headline}>{headline}</Text>
          <Text style={styles.detail}>{detail}</Text>
          <Text style={styles.xp}>+{gains.xp.toLocaleString('en-US')} XP</Text>
          {gains.levelUp !== null && <Text style={styles.levelUp}>Level {gains.levelUp}!</Text>}
          {gains.records.length > 0 && (
            <Section title={gains.records.length === 1 ? 'New PR!' : `${gains.records.length} new PRs!`}>
              {gains.records.map((r) => (
                <Body key={r.exerciseId}>{recordText(r, unit)}</Body>
              ))}
            </Section>
          )}
          {gains.quests.length > 0 && (
            <Section title="Quest complete">
              {gains.quests.map((q) => (
                <Body key={q.id}>
                  ✓ {q.title} (+{q.xp} XP)
                </Body>
              ))}
            </Section>
          )}
          {gains.achievements.length > 0 && (
            <Section title={gains.achievements.length === 1 ? 'Badge unlocked' : 'Badges unlocked'}>
              {gains.achievements.map((a) => (
                <Body key={a.id}>
                  ★ {a.title}: {a.description}
                </Body>
              ))}
            </Section>
          )}
          <View style={{ alignSelf: 'stretch', gap: 8 }}>
            <RecapView recap={recap} onRequest={onRecap} auto={autoRecap} />
            <Button label="Continue" onPress={onClose} />
          </View>
        </ScrollView>
        {party && confetti && <Confetti />}
      </View>
    </Modal>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  xp: { color: colors.accent, fontSize: 20, fontWeight: '800' },
  levelUp: { color: colors.good, fontSize: 22, fontWeight: '800' },
  section: { alignSelf: 'stretch', backgroundColor: colors.raised, borderRadius: 12, padding: 12, gap: 4 },
  sectionTitle: { color: colors.text, fontSize: 17, fontWeight: '800' },
  content: {
    padding: 16,
    paddingBottom: 32,
    gap: 16,
    // Keeps the browser preview phone-sized.
    ...(Platform.OS === 'web' ? { width: '100%', maxWidth: 480, alignSelf: 'center' as const } : {}),
  },
  sampleBanner: { backgroundColor: colors.raised, borderRadius: 12, padding: 12, minHeight: 44, justifyContent: 'center' },
  sampleText: { color: colors.text, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  tabs: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.line },
  tab: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 6 },
  tabMark: { width: 24, height: 3, borderRadius: 2, backgroundColor: 'transparent' },
  tabText: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  dialog: { backgroundColor: colors.card, borderRadius: 20, padding: 24, gap: 14, alignItems: 'center' },
  headline: { color: colors.text, fontSize: 26, fontWeight: '800', textAlign: 'center' },
  detail: { color: colors.muted, fontSize: 16, lineHeight: 22, textAlign: 'center' },
});
