import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import type { Color } from '../../domain/puzzle';
import type { EvalView } from '../../domain/analysis/perspective';
import { formatScore, winChance, type WhiteScore } from '../../domain/analysis/score';
import { useColors } from '../../state/AppContext';

/** Width the bar takes next to a board: the bar and the gap. */
export const EVAL_BAR = 18;

/** Vertical bar: the light part is White's share, sized by winning chances, at White's end of the board.
 * The user's share therefore grows from their own side in either perspective; `view` only decides the number read aloud. */
export function EvalBar({
  score,
  view,
  height,
  orientation,
  animate,
}: {
  score: WhiteScore | null;
  view: EvalView;
  height: number;
  orientation: Color;
  animate: boolean;
}) {
  const c = useColors();
  const share = score ? winChance(score, 'w') / 100 : 0.5;
  const v = useSharedValue(share);
  useEffect(() => {
    v.set(animate ? withTiming(share, { duration: 250 }) : share);
  }, [share, animate, v]);
  const white = useAnimatedStyle(() => ({ height: `${v.get() * 100}%` }));
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={
        score ? `Evaluation bar, ${formatScore(score, view.color)}, ${view.label}` : 'Evaluation bar, no result yet'
      }
      style={{
        width: 12,
        height,
        borderRadius: 4,
        overflow: 'hidden',
        backgroundColor: '#3A3833',
        borderWidth: 1,
        borderColor: c.border,
        justifyContent: orientation === 'w' ? 'flex-end' : 'flex-start',
        opacity: score ? 1 : 0.5,
      }}
    >
      <Animated.View style={[{ backgroundColor: '#F4F1EA' }, white]} />
    </View>
  );
}
