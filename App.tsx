import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { makeBackup, readBackup } from './src/backup';
import { pickBackupFile, shareBackupFile } from './src/backupFile';
import { logWeight } from './src/bodyweight';
import { isDemoWorkout, makeDemoWorkouts } from './src/demo';
import { computeStanding, type Standing } from './src/ranks';
import { RankBadge } from './src/RankBadge';
import { restSecondsFor } from './src/rest';
import { cancelRestAlert, scheduleRestAlert } from './src/restAlert';
import { RestTimerBar, type RestState } from './src/RestTimer';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { ProgressScreen } from './src/screens/ProgressScreen';
import { RankScreen } from './src/screens/RankScreen';
import { TrainScreen } from './src/screens/TrainScreen';
import * as storage from './src/storage';
import type { BodyweightEntry, Profile, Workout } from './src/types';
import { Body, Button, colors } from './src/ui';

const TABS = ['Rank', 'Train', 'Progress', 'Profile'] as const;
type Tab = (typeof TABS)[number];

interface Result {
  before: Standing;
  after: Standing;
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

  useEffect(() => {
    (async () => {
      const data = await storage.loadAll();
      setProfile(data.profile);
      setWorkouts(data.workouts);
      setDraft(data.draft);
      setBodyweights(data.bodyweights);
      // A keychain problem should only switch off AI workouts, never block the app.
      setApiKey(await storage.loadApiKey().catch(() => null));
      setLoaded(true);
    })().catch(() => {
      setSaveFailed(true);
      setLoaded(true);
    });
  }, []);

  const standing = useMemo(() => (profile ? computeStanding(profile, workouts) : null), [profile, workouts]);
  const hasSampleData = workouts.some(isDemoWorkout);

  const persist = (save: Promise<void>) => {
    save.then(() => setSaveFailed(false)).catch(() => setSaveFailed(true));
  };
  const changeDraft = (next: storage.Draft | null) => {
    setDraft(next);
    persist(storage.saveDraft(next));
  };
  const changeWorkouts = (next: Workout[]) => {
    setWorkouts(next);
    persist(storage.saveWorkouts(next));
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
    await shareBackupFile(makeBackup({ profile, workouts, bodyweights }));
  };
  const restoreBackup = async (): Promise<string | null> => {
    const text = await pickBackupFile();
    if (text === null) return null;
    const data = readBackup(text);
    stopRest();
    setProfile(data.profile);
    setWorkouts(data.workouts);
    setBodyweights(data.bodyweights);
    setDraft(null);
    await Promise.all([
      storage.saveProfile(data.profile),
      storage.saveWorkouts(data.workouts),
      storage.saveBodyweights(data.bodyweights),
      storage.saveDraft(null),
    ]);
    const skipped = data.skipped ? ` ${data.skipped} damaged workouts were skipped.` : '';
    return `Restored ${data.workouts.length} workouts.${skipped}`;
  };

  const finishWorkout = () => {
    if (!draft || !profile || !standing) return;
    const exercises = draft.workout.exercises
      .map((e) => ({ exerciseId: e.exerciseId, sets: e.sets.filter((s) => s.done && s.reps > 0) }))
      .filter((e) => e.sets.length > 0);
    if (!exercises.length) return;
    const next = [...workouts, { ...draft.workout, date: new Date().toISOString(), exercises }];
    setWorkouts(next);
    setDraft(null);
    stopRest();
    // Save the workout first, so a crash in between can never lose it.
    persist(storage.saveWorkouts(next).then(() => storage.saveDraft(null)));
    setResult({ before: standing, after: computeStanding(profile, next) });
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
            <Pressable accessibilityRole="button" onPress={() => setTab('Profile')} style={styles.sampleBanner}>
              <Text style={styles.sampleText}>Showing sample workouts. Remove them in Profile.</Text>
            </Pressable>
          )}
          {!profile || !standing || tab === 'Profile' ? (
            <ProfileScreen
              key={profile ? 'edit' : 'setup'}
              profile={profile}
              hasApiKey={!!apiKey}
              onSave={changeProfile}
              workoutCount={workouts.filter((w) => !isDemoWorkout(w)).length}
              onExport={exportBackup}
              onRestore={restoreBackup}
              onSaveApiKey={async (key) => {
                await storage.saveApiKey(key);
                setApiKey(key);
              }}
              hasSampleData={hasSampleData}
              onLoadSampleData={() => {
                if (!profile) return;
                changeWorkouts([...makeDemoWorkouts(profile), ...workouts]);
                setTab('Rank');
              }}
              onRemoveSampleData={() => changeWorkouts(workouts.filter((w) => !isDemoWorkout(w)))}
            />
          ) : tab === 'Rank' ? (
            <RankScreen standing={standing} unit={profile.unit} onTrain={() => setTab('Train')} />
          ) : tab === 'Train' ? (
            <TrainScreen
              profile={profile}
              workouts={workouts}
              draft={draft}
              apiKey={apiKey}
              onDraft={changeDraft}
              onFinish={finishWorkout}
              onDelete={(id) => changeWorkouts(workouts.filter((w) => w.id !== id))}
              onOpenProfile={() => setTab('Profile')}
              onSetDone={(exerciseId) => startRest(restSecondsFor(exerciseId))}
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
                onPress={() => setTab(name)}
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
          onClose={() => {
            setResult(null);
            setTab('Rank');
          }}
        />
      )}
    </SafeAreaProvider>
  );
}

function ResultModal({ result, onClose }: { result: Result; onClose: () => void }) {
  const before = result.before.overall?.rank ?? null;
  const after = result.after.overall?.rank ?? null;
  const gained = after && before ? after.rp - before.rp : 0;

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
        <View style={styles.dialog}>
          <RankBadge rank={after} size={140} />
          <Text style={styles.headline}>{headline}</Text>
          <Text style={styles.detail}>{detail}</Text>
          <Button label="Continue" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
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
  dialog: { width: '100%', maxWidth: 400, backgroundColor: colors.card, borderRadius: 20, padding: 24, gap: 16, alignItems: 'center' },
  headline: { color: colors.text, fontSize: 26, fontWeight: '800', textAlign: 'center' },
  detail: { color: colors.muted, fontSize: 16, lineHeight: 22, textAlign: 'center' },
});
