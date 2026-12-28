import { View } from 'react-native';

import { moveCount, outcomeFor, REASON_TEXT } from '../../domain/game/game';
import { signed } from '../../domain/game/gameRating';
import type { GameView } from '../../services/gameController';
import { useColors } from '../../state/AppContext';
import { Button, Card, Row, Divider, Stat, T } from '../components';
import { Sheet } from '../components/Sheet';
import { space, type } from '../theme';
import { formatDuration } from './format';

/** Result, reason and rating change after a game. Can be dismissed to look at the final position. */
export function EndSheet({
  view,
  visible,
  onClose,
  onAnalyze,
  onRematch,
  onNew,
  onLeave,
  onRetrySave,
}: {
  view: GameView;
  visible: boolean;
  onClose: () => void;
  onAnalyze: () => void;
  onRematch: () => void;
  onNew: () => void;
  onLeave: () => void;
  onRetrySave: () => void;
}) {
  const c = useColors();
  const { game: g, ratingChange: r } = view;
  if (!g.result) return null;
  const o = outcomeFor(g.result, g.playerColor);
  const tone = o === 'win' ? c.success : o === 'loss' ? c.danger : c.text;
  return (
    <Sheet visible={visible} onClose={onClose} testID="game-over">
      <T variant="title" center color={tone} testID="game-result">
        {o === 'win' ? 'You won' : o === 'loss' ? 'You lost' : 'Draw'}
      </T>
      <T muted center style={{ marginTop: 2 }}>
        {REASON_TEXT[g.reason!].replace(/^./, (x) => x.toUpperCase())}
      </T>

      <Card style={{ marginTop: space.lg, alignItems: 'center' }}>
        {g.rated ? (
          r ? (
            <>
              <T variant="caption" muted>
                Gameplay rating{r.provisional ? ', provisional' : ''}
              </T>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.sm }}>
                <T muted style={type.tabular}>
                  {r.before} →
                </T>
                <T variant="display" style={type.tabular} testID="rating-after">
                  {r.after}
                </T>
                <T
                  variant="heading"
                  color={r.change > 0 ? c.success : r.change < 0 ? c.danger : c.textMuted}
                  style={type.tabular}
                  testID="rating-change"
                >
                  {signed(r.change)}
                </T>
              </View>
            </>
          ) : (
            <T muted>{view.saveError ? 'Not saved yet' : 'Saving…'}</T>
          )
        ) : (
          <T muted>Unrated game. Your gameplay rating did not change.</T>
        )}
      </Card>
      {view.saveError && (
        <Card style={{ marginTop: space.md }}>
          <T color={c.danger}>The result could not be saved. {view.saveError}</T>
          <Button title="Try again" compact onPress={onRetrySave} style={{ marginTop: space.sm }} />
        </Card>
      )}

      <View style={{ flexDirection: 'row', marginTop: space.lg }}>
        <Stat label="Computer" value={String(g.strength)} hint="approximate rating" />
        <Stat
          label="Moves"
          value={String(moveCount(g.moves.length))}
          hint={g.playerColor === 'w' ? 'You played White' : 'You played Black'}
        />
        <Stat label="Duration" value={formatDuration(g.activeMs)} />
      </View>

      <Button
        title="Analyze game"
        onPress={onAnalyze}
        disabled={!view.saved || g.moves.length === 0}
        style={{ marginTop: space.lg }}
        testID="analyze-game"
      />
      <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
        <Button
          title="Rematch"
          variant="secondary"
          style={{ flex: 1 }}
          onPress={onRematch}
          disabled={!view.saved}
          testID="rematch"
        />
        <Button
          title="Change settings"
          variant="secondary"
          style={{ flex: 1 }}
          onPress={onNew}
          disabled={!view.saved}
        />
      </View>
      <View style={{ marginTop: space.xs }}>
        <Row title="Look at the final position" onPress={onClose} />
        <Divider />
        <Row title="Back to Play" onPress={onLeave} testID="back-to-play" />
      </View>
    </Sheet>
  );
}
