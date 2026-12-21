import Svg, { Path, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import { emblemShapes } from './emblem';
import type { Rank } from './ranks';

/** The rank emblem, drawn in the style of Rainbow Six Siege ranks. */
export function RankBadge({ rank, size }: { rank: Rank | null; size: number }) {
  const shapes = emblemShapes(rank ? rank.tierIndex : null, rank?.division ?? '');
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel={rank?.label ?? 'Unranked'}>
      {shapes.map((s, i) => {
        const stroke = 'stroke' in s && s.stroke ? { stroke: s.stroke, strokeWidth: s.sw, strokeLinejoin: 'miter' as const } : {};
        switch (s.kind) {
          case 'poly':
            return <Polygon key={i} points={s.points} fill={s.fill ?? 'none'} opacity={s.opacity} {...stroke} />;
          case 'path':
            return <Path key={i} d={s.d} fill={s.fill ?? 'none'} opacity={s.opacity} {...stroke} />;
          case 'rect':
            return <Rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.r} fill={s.fill ?? 'none'} {...stroke} />;
          case 'text':
            return (
              <SvgText key={i} x={s.x} y={s.y} fill={s.fill} fontSize={s.size} fontWeight="900" fontFamily="Arial" textAnchor="middle">
                {s.text}
              </SvgText>
            );
        }
      })}
    </Svg>
  );
}
