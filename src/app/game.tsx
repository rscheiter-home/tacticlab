import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ComponentRef } from 'react';
import { Alert, AppState, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { WhiteScore } from '../domain/analysis/score';
import { timeLabel } from '../domain/game/clock';
import {
  currentFen,
  DRAW_MIN_PLIES,
  DRAW_RETRY_PLIES,
  drawOfferState,
  isOver,
  isPlayerTurn,
  MODE_LABEL,
  searchPosition,
  turnOf,
  type Game,
} from '../domain/game/game';
import { captures } from '../domain/game/rules';
import { EngineBot } from '../engine/bot';
import { ANALYSIS } from '../engine/engineInfo';
import { GameController } from '../services/gameController';
import { canAbort, type GamePrefs } from '../services/games';
import { useApp } from '../state/AppContext';
import { EngineSlot, type EngineSession } from '../ui/analysis/EngineSlot';
import { evalView } from '../domain/analysis/perspective';
import { EVAL_BAR, EvalBar } from '../ui/analysis/EvalBar';
import { useLiveAnalysis } from '../ui/analysis/useAnalysis';
import { Board } from '../ui/board/Board';
import { Button, Divider, EmptyState, IconButton, Loading, Row, SwitchRow, T } from '../ui/components';
import { Sheet } from '../ui/components/Sheet';
import { haptic, playSound } from '../ui/feedback';
import { EndSheet } from '../ui/game/EndSheet';
import { PlayerBar } from '../ui/game/PlayerBar';
import { useStartGame } from '../ui/game/useStartGame';
import { BOARD_THEMES, radius, space } from '../ui/theme';
import { Split } from '../ui/components/Split';
import { boardSizeFor, gutter, layoutKind } from '../ui/layout';

export default function GameScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { games } = useApp();
  const [loaded, setLoaded] = useState<{ game: Game; prefs: GamePrefs } | 'missing' | null>(null);

  useEffect(() => {
    let alive = true;
    void Promise.all([games.repo.loadGame(Number(id)), games.prefs()]).then(
      ([game, prefs]) => alive && setLoaded(game ? { game, prefs } : 'missing'),
      () => alive && setLoaded('missing'),
    );
    return () => {
      alive = false;
    };
  }, [games, id]);

  if (loaded === 'missing') {
    return (
      <EmptyState
        glyph="♟"
        title="This game is not available"
        message="It may have been deleted."
        action={<Button title="Close" onPress={() => router.back()} />}
      />
    );
  }
  // Keyed: a rematch replaces the route params and needs a fresh controller.
  return loaded && loaded.game.id === Number(id) ? <Play key={id} {...loaded} /> : <Loading />;
}

/** True while this screen is in front and the app is not in the background. */
function useActive(): boolean {
  const focused = useIsFocused();
  const [foreground, setForeground] = useState(true);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      // "inactive" is only a passing overlay such as Control Center; the clock goes on.
      if (s === 'background') setForeground(false);
      else if (s === 'active') setForeground(true);
    });
    return () => sub.remove();
  }, []);
  return focused && foreground;
}

function Play({ game: initial, prefs: initialPrefs }: { game: Game; prefs: GamePrefs }) {
  const { games, settings, colors: c, analysisCache, bumpData } = useApp();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const focused = useIsFocused();
  const active = useActive();
  const start = useStartGame('replace');

  const [controller] = useState(() => new GameController(initial, { save: (g) => games.save(g), now: games.now }));
  const view = useSyncExternalStore(controller.subscribe, controller.getView);
  const { game } = view;
  const over = isOver(game);
  const you = game.playerColor;

  const [session, setSession] = useState<EngineSession | null>(null);
  const onSession = useCallback((s: EngineSession | null) => setSession(s), []);
  const engine = session?.state?.engine ?? null;

  useEffect(() => controller.setBot(engine ? new EngineBot(engine) : null), [controller, engine]);
  useEffect(() => {
    if (!active) return;
    controller.resume();
    return () => controller.suspend();
  }, [controller, active]);

  // Other screens show the result and rating as soon as they are stored.
  const { saved } = view;
  const wasSaved = useRef(saved);
  useEffect(() => {
    if (saved && !wasSaved.current) bumpData();
    wasSaved.current = saved;
  }, [saved, bumpData]);

  const [prefs, setPrefs] = useState(initialPrefs);
  const updatePrefs = (patch: Partial<GamePrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    void games.savePrefs(next);
  };
  const [orientation, setOrientation] = useState(you);
  const [menu, setMenu] = useState(false);
  const [endOpen, setEndOpen] = useState(true);
  /** Looking back through the game; null shows the current position. */
  const [viewPly, setViewPly] = useState<number | null>(null);
  const plies = game.moves.length;
  const ply = viewPly === null || viewPly > plies ? plies : viewPly;
  const live = ply === plies;
  const fen = ply === plies ? currentFen(game) : ply === 0 ? game.initialFen : game.moves[ply - 1]!.fen;
  const goPly = (n: number) => setViewPly(n >= plies ? null : Math.max(0, n));

  // Feedback for moves that appear on the board.
  const heard = useRef(plies);
  useEffect(() => {
    const last = game.moves[plies - 1];
    if (plies > heard.current && last) {
      playSound(last.san.includes('x') ? 'capture' : 'move', settings.sound);
      if (last.san.endsWith('+')) haptic('move', settings.haptics);
    }
    heard.current = plies;
  }, [plies, game.moves, settings.sound, settings.haptics]);
  useEffect(() => {
    if (over) haptic('success', settings.haptics);
  }, [over, settings.haptics]);

  // ------------------------------------------------------------ assistance (never in rated games)

  const assisted = game.mode === 'assisted' && !game.rated;
  const showBar = prefs.evalBar && !game.rated;
  const [hint, setHint] = useState<{ ply: number; level: 1 | 2 } | null>(null);
  const hintLevel = assisted && hint?.ply === plies ? hint.level : 0;
  const myTurn = isPlayerTurn(game);
  const wantsAnalysis = active && myTurn && !game.rated && (showBar || (assisted && (prefs.arrows || hintLevel > 0)));
  const position = searchPosition(game);
  const analysis = useLiveAnalysis(
    session?.state ?? null,
    session?.epoch ?? 0,
    wantsAnalysis ? position.fen : null,
    position.moves,
    ANALYSIS.initialMs,
  ).analysis;
  const top = analysis?.lines[0] ?? null;
  // The bar keeps its last value while the computer thinks.
  const fresh = top?.score ?? analysis?.status.score ?? null;
  const [held, setHeld] = useState<WhiteScore | null>(null);
  if (fresh && JSON.stringify(fresh) !== JSON.stringify(held)) setHeld(fresh);
  const best = top?.moves[0] ?? null;
  const arrows =
    assisted && live && myTurn && best && (prefs.arrows || hintLevel === 2)
      ? [{ from: best.from, to: best.to, color: 'rgba(40, 110, 190, 0.85)' }]
      : [];

  const askUnrated = (message: string, then: () => void, mode: 'friendly' | 'assisted') => {
    if (!game.rated) {
      if (mode === 'assisted' && game.mode !== 'assisted') controller.makeUnrated('assisted');
      then();
      return;
    }
    Alert.alert('Continue unrated?', message, [
      { text: 'Keep it rated', style: 'cancel' },
      {
        text: 'Make unrated',
        style: 'destructive',
        onPress: () => {
          controller.makeUnrated(mode);
          then();
        },
      },
    ]);
  };
  const RATING_NOTE =
    'You can keep playing and analyze the game afterward, but the result will not change your gameplay rating.';

  const takeBack = () =>
    askUnrated(
      `Taking back a move will make this game unrated. ${RATING_NOTE}`,
      () => {
        setViewPly(null);
        controller.takeback();
      },
      game.mode === 'assisted' ? 'assisted' : 'friendly',
    );
  const askHint = () =>
    askUnrated(
      `A hint will make this game unrated. ${RATING_NOTE}`,
      () => {
        setViewPly(null);
        setHint({ ply: plies, level: hintLevel >= 1 ? 2 : 1 });
      },
      'assisted',
    );

  // ------------------------------------------------------------ actions

  const leave = () => {
    controller.suspend();
    void controller.flushed().then(bumpData);
    if (router.canGoBack()) router.back();
    else router.replace('/play');
  };
  const closeMenuThen = (fn: () => void) => () => {
    setMenu(false);
    // iOS cannot show an alert while the sheet is still closing.
    setTimeout(fn, 350);
  };
  const resign = () => {
    if (game.rated && canAbort(game)) {
      Alert.alert('Cancel this game?', 'You have not moved yet, so your rating does not change.', [
        { text: 'Keep playing', style: 'cancel' },
        {
          text: 'Cancel game',
          style: 'destructive',
          onPress: () => {
            controller.suspend();
            void controller
              .flushed()
              .then(() => games.remove(game.id))
              .then(bumpData);
            router.back();
          },
        },
      ]);
      return;
    }
    Alert.alert('Resign this game?', game.rated ? 'It counts as a loss.' : 'The game ends here.', [
      { text: 'Keep playing', style: 'cancel' },
      { text: 'Resign', style: 'destructive', onPress: () => controller.resign() },
    ]);
  };
  const offer = drawOfferState(game);
  const claim = controller.claimableDraw();
  const explore = () => router.push({ pathname: '/game-review', params: { id: String(game.id) } });

  const material = captures(game.initialFen, fen);
  const lead = (s: 'w' | 'b') => (s === 'w' ? material.balance : -material.balance);
  const bar = (s: 'w' | 'b') => (
    <PlayerBar
      name={s === you ? 'You' : 'Computer'}
      detail={s === you ? undefined : String(game.strength)}
      side={s}
      taken={material.taken[s]}
      lead={lead(s)}
      clock={game.timeControl ? readClock : null}
      active={!over && active && turnOf(game) === s && (s === you || view.thinking) && plies > 0}
    />
  );
  const readClock = useCallback(() => controller.clockNow(), [controller]);

  const extra = insets.top + insets.bottom + 330;
  const kind = layoutKind(width, height);
  const boardSize = boardSizeFor({
    width,
    height,
    phone: Math.min(width - (showBar ? 42 : 24), height - extra, 560),
    chrome: insets.top + insets.bottom + 240,
    share: 0.64,
  });
  const bottom = orientation;
  const upper = bottom === 'w' ? 'b' : 'w';
  const last = ply > 0 ? game.moves[ply - 1]! : null;
  const hintText =
    hintLevel > 0
      ? best
        ? hintLevel === 1
          ? 'Hint: the marked piece. Tap again for the move.'
          : `Hint: ${best.san}`
        : 'Looking for a hint…'
      : null;

  const status = view.error
    ? 'Paused'
    : over
      ? game.result === 'draw'
        ? 'Draw'
        : (game.result === 'white') === (you === 'w')
          ? 'You won'
          : 'You lost'
      : !live
        ? `Looking back at move ${Math.max(1, Math.ceil(ply / 2))}`
        : view.offering
          ? 'The computer is considering your offer…'
          : view.drawDeclined
            ? 'Draw declined. Your move'
            : (hintText ?? (myTurn ? 'Your move' : engine ? 'Computer is thinking…' : 'Starting the engine…'));

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {focused && !over && <EngineSlot cache={analysisCache} onSession={onSession} />}
      <View style={[styles.header, { paddingTop: insets.top + space.xs }]}>
        <Pressable
          onPress={leave}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Leave game"
          testID="leave-game"
        >
          <Text style={{ fontSize: 22, color: c.text }}>✕</Text>
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <T variant="bodyStrong" testID="game-mode">
            {MODE_LABEL[game.mode]} game
          </T>
          <T variant="caption" muted>
            {timeLabel(game.timeControl)}
            {game.originalMode === 'rated' && !game.rated ? ' · now unrated' : ''}
          </T>
        </View>
        <View style={{ width: 22 }} />
      </View>

      <Split
        kind={kind}
        boardWidth={boardSize + (showBar ? EVAL_BAR : 0)}
        board={
          <>
            <View style={{ paddingHorizontal: space.lg }}>{bar(upper)}</View>
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, marginVertical: space.sm }}>
              {showBar && (
                <EvalBar
                  score={held}
                  view={evalView(settings.evalPerspective, you)}
                  height={boardSize}
                  orientation={orientation}
                  animate={settings.animations}
                />
              )}
              <Board
                fen={fen}
                orientation={orientation}
                size={boardSize}
                theme={BOARD_THEMES[settings.boardTheme]}
                movable={live && myTurn && !view.error ? you : null}
                onMove={(uci) => controller.playerMove(uci)}
                lastMove={last}
                hintSquare={hintLevel === 1 && live ? (best?.from ?? null) : null}
                arrows={arrows}
                showCoordinates={settings.showCoordinates}
                animate={settings.animations}
                onInteract={(k) => haptic(k, settings.haptics)}
              />
            </View>
            <View style={{ paddingHorizontal: space.lg }}>{bar(bottom)}</View>
          </>
        }
      >
        <View style={{ paddingHorizontal: space.lg, minHeight: 30, marginTop: space.xs }}>
          <T variant="caption" muted={!hintText} center testID="game-status">
            {status}
          </T>
        </View>
        {view.error && (
          <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
            <T center>The computer cannot move. {view.error}</T>
            <Button title="Try again" compact onPress={() => controller.retry()} testID="retry-engine" />
          </View>
        )}
        {view.saveError && !over && (
          <Button
            title="Saving failed. Try again"
            variant="danger"
            compact
            onPress={() => controller.retrySave()}
            style={{ marginHorizontal: space.lg }}
          />
        )}
        {claim && !over && (
          <Button
            title={claim === 'threefold' ? 'Claim draw (threefold repetition)' : 'Claim draw (fifty moves)'}
            variant="secondary"
            compact
            onPress={() => controller.claimDraw()}
            style={{ marginHorizontal: space.lg }}
            testID="claim-draw"
          />
        )}
        {over && !endOpen && (
          <Button
            title="Show result"
            compact
            onPress={() => setEndOpen(true)}
            style={{ marginHorizontal: space.lg }}
            testID="show-result"
          />
        )}
        <MoveStrip key={kind} game={game} ply={ply} onGo={goPly} list={kind === 'wide'} />
      </Split>

      <View
        style={[
          styles.toolbar,
          {
            paddingBottom: insets.bottom + space.xs,
            paddingHorizontal: gutter(width, space.sm),
            borderTopColor: c.border,
            backgroundColor: c.surface,
          },
        ]}
      >
        <IconButton label="Back" glyph="◀" onPress={() => goPly(ply - 1)} disabled={ply === 0} />
        <IconButton label="Forward" glyph="▶" onPress={() => goPly(ply + 1)} disabled={live} />
        <IconButton
          label="Take back"
          glyph="↺"
          onPress={takeBack}
          disabled={over || plies < (myTurn ? 2 : 1)}
          testID="take-back"
        />
        {assisted && (
          <IconButton label="Hint" glyph="💡" onPress={askHint} disabled={!myTurn || hintLevel === 2} testID="hint" />
        )}
        <IconButton label="More" glyph="⋯" onPress={() => setMenu(true)} testID="game-menu" />
      </View>

      <Sheet visible={menu} onClose={() => setMenu(false)}>
        {!over && (
          <>
            <Row
              title="Offer a draw"
              subtitle={
                offer === 'tooEarly'
                  ? `Possible from move ${DRAW_MIN_PLIES / 2 + 1}`
                  : offer === 'tooSoon'
                    ? `Possible again ${DRAW_RETRY_PLIES / 2} moves after the last offer`
                    : offer === 'notYourTurn'
                      ? 'Possible on your turn'
                      : 'The computer accepts when it does not think it is better'
              }
              onPress={
                offer === 'ok'
                  ? () => {
                      setMenu(false);
                      controller.offerDraw();
                    }
                  : undefined
              }
              testID="offer-draw"
            />
            <Divider />
            <Row
              title={game.rated && canAbort(game) ? 'Cancel game' : 'Resign'}
              onPress={closeMenuThen(resign)}
              testID="resign"
            />
            <Divider />
          </>
        )}
        <Row
          title="Flip board"
          onPress={() => {
            setMenu(false);
            setOrientation((o) => (o === 'w' ? 'b' : 'w'));
          }}
        />
        {!over && (
          <>
            <Divider />
            <SwitchRow
              title="Evaluation bar"
              subtitle={game.rated ? 'Makes this game unrated' : 'Shows who is better, as the engine sees it'}
              value={showBar}
              onChange={(on) =>
                game.rated
                  ? closeMenuThen(() =>
                      askUnrated(
                        `The evaluation bar will make this game unrated. ${RATING_NOTE}`,
                        () => updatePrefs({ evalBar: true }),
                        'friendly',
                      ),
                    )()
                  : updatePrefs({ evalBar: on })
              }
            />
            {assisted ? (
              <>
                <Divider />
                <SwitchRow
                  title="Best-move arrow"
                  value={prefs.arrows}
                  onChange={(arrows) => updatePrefs({ arrows })}
                />
                <Divider />
                <Row
                  title="Explore this position"
                  subtitle="Try moves with the engine. The game waits for you."
                  onPress={closeMenuThen(explore)}
                  testID="explore"
                />
              </>
            ) : (
              <>
                <Divider />
                <Row
                  title="Give me a hint"
                  subtitle={game.rated ? 'Makes this game unrated' : 'Switches to assisted mode'}
                  onPress={closeMenuThen(askHint)}
                  testID="menu-hint"
                />
              </>
            )}
          </>
        )}
        <Divider />
        <Row
          title="Leave game"
          subtitle={over ? undefined : 'The game is saved and the clock stops. Resume it from Play.'}
          onPress={closeMenuThen(leave)}
        />
      </Sheet>

      <EndSheet
        view={view}
        visible={over && endOpen && focused}
        onClose={() => setEndOpen(false)}
        onAnalyze={() => router.replace({ pathname: '/game-review', params: { id: String(game.id), analyze: '1' } })}
        onRematch={() => void start(prefs, game)}
        onNew={() => router.replace('/game-setup')}
        onLeave={leave}
        onRetrySave={() => controller.retrySave()}
      />
    </View>
  );
}

/** Horizontal move list that follows the game. */
function MoveStrip({
  game,
  ply,
  onGo,
  list,
}: {
  game: Game;
  ply: number;
  onGo: (ply: number) => void;
  /** Beside the board there is room for all moves in a card, instead of one line that scrolls sideways. */
  list: boolean;
}) {
  const { colors: c } = useApp();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const places = useRef(new Map<number, number>());
  useEffect(() => {
    const at = Math.max(0, (places.current.get(ply) ?? 0) - 120);
    if (ply >= game.moves.length) scroll.current?.scrollToEnd({ animated: true });
    else scroll.current?.scrollTo({ ...(list ? { y: at } : { x: at }), animated: true });
  }, [ply, game.moves.length, list]);
  if (list && game.moves.length === 0) return null;
  return (
    <ScrollView
      ref={scroll}
      horizontal={!list}
      showsHorizontalScrollIndicator={false}
      onContentSizeChange={() => ply >= game.moves.length && scroll.current?.scrollToEnd({ animated: false })}
      style={[
        { flexGrow: 0, marginTop: space.xs },
        list && {
          maxHeight: 420,
          marginHorizontal: space.lg,
          borderRadius: radius.lg,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: c.border,
          backgroundColor: c.surface,
        },
      ]}
      contentContainerStyle={
        list
          ? { flexDirection: 'row', flexWrap: 'wrap', padding: space.md }
          : { paddingHorizontal: space.lg, alignItems: 'center', minHeight: 36 }
      }
    >
      {game.moves.map((m, i) => {
        const on = ply === i + 1;
        const parts = (i === 0 ? game.initialFen : game.moves[i - 1]!.fen).split(' ');
        return (
          <Pressable
            key={i}
            onPress={() => onGo(i + 1)}
            onLayout={(e) => places.current.set(i + 1, e.nativeEvent.layout[list ? 'y' : 'x'])}
            accessibilityRole="button"
            accessibilityLabel={`Go to ${m.san}`}
            accessibilityState={{ selected: on }}
            style={{
              paddingHorizontal: 7,
              paddingVertical: 7,
              borderRadius: radius.sm,
              backgroundColor: on ? c.accentSoft : 'transparent',
            }}
          >
            <Text style={{ fontSize: 15, fontWeight: '600', color: on ? c.accent : c.text }}>
              {parts[1] === 'w' ? <Text style={{ color: c.textMuted }}>{parts[5]}. </Text> : null}
              {m.san}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
    gap: space.md,
  },
  toolbar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: space.xs,
    paddingHorizontal: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
