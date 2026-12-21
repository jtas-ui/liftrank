import { useRef, useState, type ComponentRef } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LineChart, shortDate } from '../Chart';
import { getExercise } from '../exercises';
import type { Achievement, Progress } from '../gamify';
import { RANKED_LIFTS, TIERS, type Standing } from '../ranks';
import { RankBadge } from '../RankBadge';
import { canShareImage, shareViewAsImage } from '../shareImage';
import type { Unit } from '../types';
import { Body, Button, Card, Chip, colors, ErrorText, Heading, Title } from '../ui';
import { formatWeight, toUnit } from '../units';

export function RankScreen({ standing, progress, unit, onTrain }: {
  standing: Standing;
  progress: Progress;
  unit: Unit;
  onTrain: () => void;
}) {
  const { overall, lifts, missing } = standing;
  const [sharing, setSharing] = useState(false);
  return (
    <>
      <Title>Your rank</Title>

      <Card style={{ alignItems: 'center', paddingVertical: 24 }}>
        <RankBadge rank={overall?.rank ?? null} size={160} />
        {overall ? (
          <>
            <Text style={styles.rankName}>{overall.rank.label}</Text>
            <Text style={styles.rp}>{overall.rank.rp.toLocaleString('en-US')} RP</Text>
            <Bar progress={overall.rank.progress} color={overall.rank.tier.color} />
            <Body muted>
              {overall.kgToNext !== null
                ? `Add ${formatWeight(overall.kgToNext, unit)} to your total for ${overall.rank.nextLabel}`
                : 'Top tier. Every extra pound still earns RP.'}
            </Body>
            <Body>Stronger than about {Math.floor(overall.percentile)}% of people who lift</Body>
            <Button kind="secondary" label="Share rank card" onPress={() => setSharing(true)} />
          </>
        ) : (
          <>
            <Text style={styles.rankName}>Unranked</Text>
            <Text style={styles.centered}>
              Placements: {RANKED_LIFTS.length - missing.length} of {RANKED_LIFTS.length} done. Log{' '}
              {missing.map((id) => getExercise(id).name.toLowerCase()).join(', ')} to get your rank.
            </Text>
            <Button label="Start a workout" onPress={onTrain} />
          </>
        )}
      </Card>

      <LevelCard progress={progress} />
      <QuestsCard progress={progress} />

      {progress.ranks.length > 1 && (
        <Card>
          <LineChart
            title="Rank points over time"
            unit="RP"
            color={colors.weightLine}
            points={progress.ranks.map((p) => ({ date: p.date, value: p.rp }))}
          />
        </Card>
      )}

      <Card>
        <Heading>Ranked lifts</Heading>
        {RANKED_LIFTS.map((id) => (
          <View key={id} style={styles.row}>
            <RankBadge rank={lifts[id].rank} size={44} />
            <View style={{ flex: 1 }}>
              <Body>{getExercise(id).name}</Body>
              <Body muted>{lifts[id].rank?.label ?? 'Not logged yet'}</Body>
            </View>
            {lifts[id].oneRepMaxKg > 0 && (
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.max}>{Math.round(toUnit(lifts[id].oneRepMaxKg, unit))} {unit}</Text>
                <Body muted>est. 1-rep max</Body>
              </View>
            )}
          </View>
        ))}
        {overall && <Body muted>Total: {formatWeight(overall.totalKg, unit)}. Uses your best sets from the last 90 days.</Body>}
      </Card>

      <AchievementsCard achievements={progress.achievements} />

      <Card>
        <Heading>The ladder</Heading>
        {[...TIERS].reverse().map((tier) => {
          const current = overall?.rank.tier === tier;
          return (
            <View key={tier.name} style={[styles.row, styles.ladderRow, current && { backgroundColor: colors.raised }]}>
              <View style={[styles.swatch, { backgroundColor: tier.color }]} />
              <Text style={[styles.tierName, current && { fontWeight: '800' }]}>{tier.name}</Text>
              {current && <Body>You</Body>}
            </View>
          );
        })}
      </Card>

      {sharing && overall && (
        <ShareModal standing={standing} progress={progress} unit={unit} onClose={() => setSharing(false)} />
      )}
    </>
  );
}

function Bar({ progress, color }: { progress: number; color: string }) {
  return (
    <View style={styles.track}>
      <View style={[styles.fill, { width: `${Math.min(1, Math.max(0, progress)) * 100}%`, backgroundColor: color }]} />
    </View>
  );
}

function LevelCard({ progress }: { progress: Progress }) {
  const { level, streak } = progress;
  return (
    <Card>
      <View style={styles.row}>
        <View style={styles.levelBadge}>
          <Text style={styles.levelNumber}>{level.level}</Text>
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <Heading>Level {level.level}</Heading>
          <Bar progress={level.into / level.size} color={colors.accent} />
          <Body muted>
            {(level.size - level.into).toLocaleString('en-US')} XP to level {level.level + 1}
          </Body>
        </View>
      </View>
      <View style={styles.streakRow}>
        <Text style={styles.streakNumber}>{streak.current}</Text>
        <View style={{ flex: 1 }}>
          <Body>{streak.current === 1 ? 'week' : 'weeks'} in a row</Body>
          <Body muted>
            {streak.current > 0 && !streak.trainedThisWeek
              ? 'Train this week to keep it going.'
              : streak.current === 0
                ? 'Train this week to start a streak.'
                : `Best: ${streak.best} ${streak.best === 1 ? 'week' : 'weeks'}`}
          </Body>
        </View>
      </View>
    </Card>
  );
}

function QuestsCard({ progress }: { progress: Progress }) {
  return (
    <Card>
      <Heading>This week's quests</Heading>
      {progress.quests.map((q) => (
        <View key={q.id} style={{ gap: 6 }} accessible accessibilityLabel={`${q.title}: ${q.done ? 'done' : `${q.progress} of ${q.target}`}, ${q.xp} XP`}>
          <View style={styles.row}>
            <Text style={[styles.questTitle, q.done && { color: colors.good }]}>
              {q.done ? '✓ ' : ''}
              {q.title}
            </Text>
            <Body muted>+{q.xp} XP</Body>
          </View>
          {!q.done && (
            <>
              <Bar progress={q.progress / q.target} color={colors.accent} />
              <Body muted>
                {q.progress} of {q.target}
              </Body>
            </>
          )}
        </View>
      ))}
      <Body muted>New quests every Monday.</Body>
    </Card>
  );
}

function AchievementsCard({ achievements }: { achievements: Achievement[] }) {
  const [all, setAll] = useState(false);
  const earned = achievements
    .filter((a) => a.earnedAt)
    .sort((a, b) => (b.earnedAt ?? '').localeCompare(a.earnedAt ?? ''));
  const locked = achievements.filter((a) => !a.earnedAt);
  const shown = all ? [...earned, ...locked] : [...earned.slice(0, 3), ...locked.slice(0, Math.max(0, 4 - Math.min(3, earned.length)))];
  return (
    <Card>
      <Heading>
        Badges {earned.length} of {achievements.length}
      </Heading>
      {shown.map((a) => (
        <View key={a.id} style={[styles.row, !a.earnedAt && { opacity: 0.55 }]}>
          <View style={[styles.medal, { backgroundColor: a.earnedAt ? colors.accent : colors.raised }]}>
            <Text style={[styles.medalMark, { color: a.earnedAt ? colors.onAccent : colors.muted }]}>{a.earnedAt ? '★' : '?'}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Body>{a.title}</Body>
            <Body muted>{a.description}</Body>
          </View>
          {a.earnedAt && <Body muted>{shortDate(a.earnedAt)}</Body>}
        </View>
      ))}
      <View style={{ flexDirection: 'row' }}>
        <Chip label={all ? 'Show fewer' : 'Show all badges'} onPress={() => setAll(!all)} />
      </View>
    </Card>
  );
}

function ShareModal({ standing, progress, unit, onClose }: {
  standing: Standing;
  progress: Progress;
  unit: Unit;
  onClose: () => void;
}) {
  const card = useRef<ComponentRef<typeof View>>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const overall = standing.overall!;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <ScrollView contentContainerStyle={styles.overlayContent}>
          {/* collapsable={false} keeps this view on Android so it can be captured. */}
          <View ref={card} collapsable={false} style={styles.shareCard}>
            <Text style={styles.brand}>LIFTRANK</Text>
            <RankBadge rank={overall.rank} size={150} />
            <Text style={styles.rankName}>{overall.rank.label}</Text>
            <Text style={styles.rp}>
              {overall.rank.rp.toLocaleString('en-US')} RP · Top {Math.max(1, Math.ceil(100 - overall.percentile))}%
            </Text>
            <View style={styles.shareLifts}>
              {RANKED_LIFTS.map((id) => (
                <View key={id} style={styles.shareLift}>
                  <Text style={styles.shareLiftValue} numberOfLines={1} adjustsFontSizeToFit>
                    {Math.round(toUnit(standing.lifts[id].oneRepMaxKg, unit))} {unit}
                  </Text>
                  <Text style={styles.shareLiftName}>{getExercise(id).name.replace(' Press', '')}</Text>
                </View>
              ))}
            </View>
            <Text style={styles.shareFooter}>
              Level {progress.level.level} · {progress.streak.current}-week streak · {shortDate(new Date().toISOString())}
            </Text>
          </View>
          {canShareImage ? (
            <Button
              label="Share"
              busy={busy}
              onPress={async () => {
                setBusy(true);
                setError(null);
                try {
                  await shareViewAsImage(card);
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Could not share the card.');
                } finally {
                  setBusy(false);
                }
              }}
            />
          ) : (
            <Body muted>Sharing the picture works in the iPhone app.</Body>
          )}
          {error && <ErrorText>{error}</ErrorText>}
          <Button kind="secondary" label="Close" onPress={onClose} />
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  rankName: { color: colors.text, fontSize: 34, fontWeight: '800' },
  rp: { color: colors.muted, fontSize: 16, fontWeight: '600' },
  centered: { color: colors.text, fontSize: 15, lineHeight: 21, textAlign: 'center' },
  track: { width: '100%', height: 10, borderRadius: 5, backgroundColor: colors.raised, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  max: { color: colors.text, fontSize: 18, fontWeight: '700' },
  ladderRow: { minHeight: 36, borderRadius: 8, paddingHorizontal: 10, marginVertical: -4 },
  swatch: { width: 14, height: 14, borderRadius: 4 },
  tierName: { color: colors.text, fontSize: 15, flex: 1 },
  levelBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 3,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelNumber: { color: colors.text, fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  streakRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 12 },
  streakNumber: { width: 56, textAlign: 'center', color: colors.accent, fontSize: 30, fontWeight: '800', fontVariant: ['tabular-nums'] },
  questTitle: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' },
  medal: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  medalMark: { fontSize: 17, fontWeight: '800' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)' },
  overlayContent: { flexGrow: 1, justifyContent: 'center', padding: 20, gap: 12, width: '100%', maxWidth: 420, alignSelf: 'center' },
  shareCard: {
    backgroundColor: colors.bg,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 24,
    gap: 10,
    alignItems: 'center',
  },
  brand: { color: colors.accent, fontSize: 14, fontWeight: '800', letterSpacing: 4 },
  shareLifts: { flexDirection: 'row', alignSelf: 'stretch', gap: 8, marginTop: 6 },
  shareLift: { flex: 1, backgroundColor: colors.card, borderRadius: 12, paddingVertical: 10, alignItems: 'center' },
  shareLiftValue: { color: colors.text, fontSize: 16, fontWeight: '800' },
  shareLiftName: { color: colors.muted, fontSize: 12, fontWeight: '600', marginTop: 2 },
  shareFooter: { color: colors.muted, fontSize: 13, marginTop: 4 },
});
