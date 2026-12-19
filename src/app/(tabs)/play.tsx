import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Text, View } from 'react-native';

import { currentFen, isPlayerTurn, moveCount, type Game } from '../../domain/game/game';
import type { GameListItem } from '../../domain/game/gameStats';
import { recommendedStrength } from '../../domain/game/strength';
import { canAbort, DEFAULT_PREFS, type GamePlayer, type GamePrefs } from '../../services/games';
import { useApp } from '../../state/AppContext';
import { Board } from '../../ui/board/Board';
import { Button, Card, Divider, Row, Screen, SectionTitle, T } from '../../ui/components';
import { gameDate, prefsSummary } from '../../ui/game/format';
import { GameRow } from '../../ui/game/GameRow';
import { useStartGame } from '../../ui/game/useStartGame';
import { BOARD_THEMES, radius, space } from '../../ui/theme';

interface Data {
  player: GamePlayer;
  prefs: GamePrefs;
  active: Game[];
  recent: GameListItem[];
}

export default function PlayScreen() {
  const { games, settings, colors: c, dataVersion, bumpData } = useApp();
  const [data, setData] = useState<Data | null>(null);
  const start = useStartGame('push');

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void (async () => {
        const [player, prefs, open, recent] = await Promise.all([
          games.player(),
          games.prefs(),
          games.repo.list('active'),
          games.repo.list('finished', 5),
        ]);
        const active = (await Promise.all(open.map((g) => games.repo.loadGame(g.id)))).filter((g) => g !== null);
        if (alive) setData({ player, prefs, active, recent });
      })();
      return () => {
        alive = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [games, dataVersion]),
  );

  const player = data?.player;
  const prefs = data?.prefs ?? DEFAULT_PREFS;
  const recommended = recommendedStrength(player?.rating ?? 1200);

  const quickStart = () => {
    // The first rated game asks for a starting level once.
    if (!player || player.needsStart) router.push('/game-setup');
    else void start(prefs);
  };

  const discard = (g: Game) =>
    Alert.alert(
      'Delete this game?',
      g.rated ? 'You have not moved yet, so your rating does not change.' : 'The unfinished game will be removed.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => void games.remove(g.id).then(bumpData),
        },
      ],
    );

  return (
    <Screen>
      <T variant="display">Play</T>
      <T muted style={{ marginTop: 2 }}>
        Gameplay rating{' '}
        <T variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }} testID="game-rating">
          {player?.rating ?? '–'}
        </T>
        {player?.provisional ? '  ·  provisional' : ''}
      </T>

      {(data?.active ?? []).map((g) => (
        <Card key={g.id} style={{ marginTop: space.lg }} testID="active-game">
          <View style={{ flexDirection: 'row', gap: space.lg }}>
            <View style={{ borderRadius: radius.sm, overflow: 'hidden' }}>
              <Board
                fen={currentFen(g)}
                orientation={g.playerColor}
                size={112}
                theme={BOARD_THEMES[settings.boardTheme]}
                movable={null}
                lastMove={g.moves.at(-1) ?? null}
                showCoordinates={false}
                animate={false}
              />
            </View>
            <View style={{ flex: 1 }}>
              <T variant="overline" muted>
                {g.rated ? 'Unfinished rated game' : 'Unfinished game'}
              </T>
              <T variant="heading" style={{ marginTop: 2 }}>
                Computer {g.strength}
              </T>
              <T variant="caption" muted style={{ marginTop: 2 }}>
                {isPlayerTurn(g) ? 'Your move' : "Computer's move"} · move {moveCount(g.moves.length + 1)} ·{' '}
                {gameDate(g.startedAt)}
              </T>
              <View style={{ flexDirection: 'row', gap: space.sm, marginTop: 'auto' }}>
                <Button
                  title="Resume"
                  compact
                  style={{ flex: 1 }}
                  onPress={() => router.push({ pathname: '/game', params: { id: String(g.id) } })}
                  testID="resume-game"
                />
                {(!g.rated || canAbort(g)) && (
                  <Button title="Delete" variant="secondary" compact onPress={() => discard(g)} />
                )}
              </View>
            </View>
          </View>
        </Card>
      ))}

      <Card
        onPress={quickStart}
        accessibilityLabel={`New game: ${prefsSummary(prefs, recommended)}`}
        testID="quick-start"
        style={{
          marginTop: space.lg,
          padding: space.xl,
          borderRadius: radius.xl,
          backgroundColor: c.accent,
          borderColor: c.accent,
        }}
      >
        <T variant="overline" color={c.accentText} style={{ opacity: 0.8 }}>
          Play the computer
        </T>
        <T variant="title" color={c.accentText} style={{ marginTop: space.xs }}>
          New game
        </T>
        <T color={c.accentText} style={{ opacity: 0.85, marginTop: space.xs }}>
          {prefsSummary(prefs, recommended)}
        </T>
        <View
          style={{
            alignSelf: 'flex-start',
            marginTop: space.lg,
            paddingHorizontal: space.lg,
            paddingVertical: space.sm + 2,
            borderRadius: radius.pill,
            backgroundColor: c.accentText,
          }}
        >
          <Text style={{ color: c.accent, fontWeight: '700', fontSize: 15 }}>Play ▶</Text>
        </View>
      </Card>
      <Button
        title="Change opponent, color or time"
        variant="secondary"
        onPress={() => router.push('/game-setup')}
        style={{ marginTop: space.md }}
        testID="open-setup"
      />

      {data && data.recent.length > 0 && (
        <>
          <SectionTitle>Recent games</SectionTitle>
          <Card style={{ paddingVertical: space.xs }}>
            {data.recent.map((g, i) => (
              <View key={g.id}>
                {i > 0 && <Divider />}
                <GameRow
                  game={g}
                  onPress={() => router.push({ pathname: '/game-review', params: { id: String(g.id) } })}
                />
              </View>
            ))}
          </Card>
        </>
      )}

      <Card style={{ marginTop: space.lg, paddingVertical: space.xs }}>
        <Row title="Game history" onPress={() => router.push('/games')} testID="open-history" />
        <Divider />
        <Row
          title="Gameplay statistics"
          onPress={() => router.navigate({ pathname: '/progress', params: { view: 'games', at: String(Date.now()) } })}
          testID="open-stats"
        />
        <Divider />
        <Row
          title="Import a game"
          subtitle="Review any game from PGN text or a file"
          onPress={() => router.push('/import-game')}
          testID="open-import"
        />
      </Card>
      <T variant="caption" muted center style={{ marginTop: space.xl }}>
        The gameplay rating is a local estimate, separate from your puzzle rating. It is not a Chess.com, Lichess or
        FIDE rating.
      </T>
    </Screen>
  );
}
