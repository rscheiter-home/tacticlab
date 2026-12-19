import { View } from 'react-native';

import { outcomeOf, type GameListItem } from '../../domain/game/gameStats';
import { signed } from '../../domain/game/gameRating';
import { useColors } from '../../state/AppContext';
import { Row, T } from '../components';
import { radius, space, type } from '../theme';
import { gameSubtitle, gameTitle, outcomeColors, resultText } from './format';

/** One game in a list: result, opponent, details, rating change and accuracy. */
export function GameRow({ game: g, onPress }: { game: GameListItem; onPress: () => void }) {
  const c = useColors();
  const tone = outcomeColors(c, outcomeOf(g));
  const own = g.playerColor && g.summary ? g.summary[g.playerColor].accuracy : null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <View
        style={{
          width: 46,
          alignItems: 'center',
          paddingVertical: 5,
          borderRadius: radius.sm,
          backgroundColor: tone.bg,
        }}
      >
        <T variant="caption" color={tone.fg} style={{ fontWeight: '700' }}>
          {resultText(g)}
        </T>
      </View>
      <View style={{ flex: 1 }}>
        <Row
          title={gameTitle(g)}
          subtitle={`${gameSubtitle(g)}${g.opening ? `\n${g.opening.eco} ${g.opening.name}` : ''}`}
          onPress={onPress}
          testID={`game-${g.id}`}
          right={
            <View style={{ alignItems: 'flex-end', minWidth: 52 }}>
              {g.ratingChange !== null && (
                <T
                  variant="bodyStrong"
                  color={g.ratingChange > 0 ? c.success : g.ratingChange < 0 ? c.danger : c.textMuted}
                  style={type.tabular}
                >
                  {signed(g.ratingChange)}
                </T>
              )}
              <T variant="caption" muted style={{ fontSize: 12 }}>
                {g.analysis === 'complete'
                  ? own !== null
                    ? `${Math.round(own)}%`
                    : 'Analyzed'
                  : g.analysis === 'partial'
                    ? 'Partly'
                    : ''}
              </T>
            </View>
          }
        />
      </View>
    </View>
  );
}
