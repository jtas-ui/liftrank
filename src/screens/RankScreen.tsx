import { StyleSheet, Text, View } from 'react-native';
import { getExercise } from '../exercises';
import { RANKED_LIFTS, TIERS, type Standing } from '../ranks';
import { RankBadge } from '../RankBadge';
import type { Unit } from '../types';
import { Body, Button, Card, colors, Heading, Title } from '../ui';
import { formatWeight } from '../units';

export function RankScreen({ standing, unit, onTrain }: { standing: Standing; unit: Unit; onTrain: () => void }) {
  const { overall, lifts, missing } = standing;
  return (
    <>
      <Title>Your rank</Title>

      <Card style={{ alignItems: 'center', paddingVertical: 24 }}>
        <RankBadge rank={overall?.rank ?? null} size={160} />
        {overall ? (
          <>
            <Text style={styles.rankName}>{overall.rank.label}</Text>
            <Text style={styles.rp}>{overall.rank.rp.toLocaleString('en-US')} RP</Text>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${overall.rank.progress * 100}%`, backgroundColor: overall.rank.tier.color }]} />
            </View>
            <Body muted>
              {overall.kgToNext !== null
                ? `Add ${formatWeight(overall.kgToNext, unit)} to your total for ${overall.rank.nextLabel}`
                : 'Top tier. Every extra pound still earns RP.'}
            </Body>
            <Body>Stronger than about {Math.floor(overall.percentile)}% of people who lift</Body>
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
                <Text style={styles.max}>{formatWeight(lifts[id].oneRepMaxKg, unit)}</Text>
                <Body muted>est. 1-rep max</Body>
              </View>
            )}
          </View>
        ))}
        {overall && <Body muted>Total: {formatWeight(overall.totalKg, unit)}. Uses your best sets from the last 90 days.</Body>}
      </Card>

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
    </>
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
});
