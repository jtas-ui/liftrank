import Svg, { Path, Polygon, Text as SvgText } from 'react-native-svg';
import type { Rank } from './ranks';
import { colors } from './ui';

/** A shield in the tier colour that gains a chevron every two tiers. */
export function RankBadge({ rank, size }: { rank: Rank | null; size: number }) {
  const color = rank?.tier.color ?? colors.line;
  const chevrons = rank ? 1 + Math.floor(rank.tierIndex / 2) : 0;
  const center = rank ? rank.division || '★' : '?';
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel={rank?.label ?? 'Unranked'}>
      <Polygon points="50,3 91,20 85,66 50,97 15,66 9,20" fill={color} />
      <Polygon points="50,11 83,25 78,62 50,87 22,62 17,25" fill={colors.bg} />
      {Array.from({ length: chevrons }, (_, i) => (
        <Path key={i} d={`M34 ${58 + i * 6} L50 ${66 + i * 6} L66 ${58 + i * 6}`} stroke={color} strokeWidth={3.5} fill="none" />
      ))}
      <SvgText x={50} y={50} fill={colors.text} fontSize={26} fontWeight="800" textAnchor="middle">
        {center}
      </SvgText>
    </Svg>
  );
}
